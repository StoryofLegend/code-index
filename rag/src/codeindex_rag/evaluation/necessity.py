from __future__ import annotations

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from codeindex_rag.evaluation.models import ChunkInput, NecessityAnalysis


def compute_necessity(answer: str, chunks: list[ChunkInput]) -> NecessityAnalysis:
    """Compute PN and PS by removing the top-scoring chunks and measuring quality drop.

    Key chunks are the top third (minimum 1) by retrieval score.
    Relevance is measured via TF-IDF cosine similarity between context and answer.
    """
    sorted_chunks = sorted(chunks, key=lambda c: c.score or 0.0, reverse=True)

    n_key = max(1, len(sorted_chunks) // 3)
    key_chunks = sorted_chunks[:n_key]
    reduced_chunks = sorted_chunks[n_key:]

    key_files = sorted({c.file_path for c in key_chunks})

    full_text = ' '.join(c.text for c in sorted_chunks)
    reduced_text = ' '.join(c.text for c in reduced_chunks)

    full_relevance = _text_similarity(full_text, answer)
    reduced_relevance = _text_similarity(reduced_text, answer) if reduced_text.strip() else 0.0

    pn = 1.0 - (reduced_relevance / max(full_relevance, 1e-10))
    pn = max(0.0, min(1.0, pn))
    ps = full_relevance - reduced_relevance

    return NecessityAnalysis(
        key_files=key_files,
        full_context_relevance=full_relevance,
        reduced_context_relevance=reduced_relevance,
        probability_of_necessity=pn,
        performance_shift=ps,
    )


def _text_similarity(text_a: str, text_b: str) -> float:
    if not text_a.strip() or not text_b.strip():
        return 0.0
    try:
        vect = TfidfVectorizer(sublinear_tf=True)
        tfidf = vect.fit_transform([text_a, text_b])
        sim = cosine_similarity(tfidf[0:1], tfidf[1:2])[0][0]
        return float(max(0.0, min(1.0, sim)))
    except ValueError:
        return 0.0
