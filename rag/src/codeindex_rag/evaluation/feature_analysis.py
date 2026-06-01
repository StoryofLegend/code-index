from __future__ import annotations

import re

from codeindex_rag.evaluation.models import ChunkInput, FeatureAnalysis

_IDENTIFIER_RE = re.compile(r'\b[a-zA-Z_][a-zA-Z0-9_]{2,}\b')

_STOP_WORDS = frozenset({
    'and', 'any', 'are', 'bool', 'class', 'const', 'def', 'dict', 'else',
    'false', 'for', 'from', 'function', 'get', 'have', 'how', 'import',
    'int', 'let', 'list', 'method', 'new', 'none', 'not', 'object', 'pass',
    'private', 'public', 'return', 'self', 'set', 'static', 'str', 'that',
    'the', 'this', 'true', 'type', 'var', 'void', 'what', 'when', 'where',
    'which', 'with',
})


def extract_identifiers(text: str) -> set[str]:
    tokens = _IDENTIFIER_RE.findall(text)
    return {t for t in tokens if t.lower() not in _STOP_WORDS}


def analyze_features(question: str, chunks: list[ChunkInput]) -> FeatureAnalysis:
    query_ids = extract_identifiers(question)
    chunk_text = '\n'.join(c.text for c in chunks)
    chunk_ids = extract_identifiers(chunk_text)

    matching = query_ids & chunk_ids

    precision = len(matching) / len(chunk_ids) if chunk_ids else 0.0
    recall = len(matching) / len(query_ids) if query_ids else 0.0

    return FeatureAnalysis(
        query_identifiers=sorted(query_ids),
        retrieved_identifiers=sorted(chunk_ids),
        precision=min(1.0, precision),
        recall=min(1.0, recall),
        top_features=sorted(matching),
    )
