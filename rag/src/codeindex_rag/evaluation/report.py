from __future__ import annotations

from codeindex_rag.evaluation.models import (
    EvaluationReport,
    EvaluationRequest,
    FeatureAnalysis,
    NecessityAnalysis,
    RAGXplainScores,
)


def build_report(
    request: EvaluationRequest,
    ragxplain: RAGXplainScores,
    feature_analysis: FeatureAnalysis,
    necessity: NecessityAnalysis | None,
) -> EvaluationReport:
    return EvaluationReport(
        question=request.question,
        answer=request.answer,
        retrieved_files=_unique_files(request),
        ragxplain=ragxplain,
        feature_analysis=feature_analysis,
        necessity=necessity,
        narrative=_build_narrative(request.question, ragxplain, feature_analysis, necessity),
    )


def _unique_files(request: EvaluationRequest) -> list[str]:
    seen: set[str] = set()
    files: list[str] = []
    for chunk in request.chunks:
        if chunk.file_path not in seen:
            seen.add(chunk.file_path)
            files.append(chunk.file_path)
    return files


def _build_narrative(
    question: str,
    ragxplain: RAGXplainScores,
    feature: FeatureAnalysis,
    necessity: NecessityAnalysis | None,
) -> str:
    ca = ragxplain.context_adherence
    ar = ragxplain.answer_relevancy
    sim = ragxplain.similarity

    lines = [
        '## Report di Valutazione RAG',
        '',
        f'**Domanda**: {question}',
        '',
        '### RAGXplain — LLM-as-a-Judge',
        f'- **Context Adherence** (fedeltà): {ca.score:.2f} — {ca.explanation}',
        f'- **Answer Relevancy** (pertinenza): {ar.score:.2f} — {ar.explanation}',
        f'- **Similarity/Alignment** (allineamento): {sim.score:.2f} — {sim.explanation}',
        '',
        '### Analisi delle Feature (Identificatori)',
        f'- Identificatori nella query: {", ".join(feature.query_identifiers[:10]) or "nessuno"}',
        f'- Feature corrispondenti nel contesto: {", ".join(feature.top_features[:10]) or "nessuna"}',
        f'- Precision: {feature.precision:.2f} | Recall: {feature.recall:.2f}',
    ]

    if necessity:
        lines += [
            '',
            '### Analisi della Necessità (PN & PS)',
            f'- File chiave: {", ".join(necessity.key_files) or "nessuno"}',
            f'- Rilevanza con contesto completo: {necessity.full_context_relevance:.2f}',
            f'- Rilevanza senza file chiave: {necessity.reduced_context_relevance:.2f}',
            f'- **Probability of Necessity (PN)**: {necessity.probability_of_necessity:.2f}'
            f' — {_pn_label(necessity.probability_of_necessity)}',
            f'- **Performance Shift (PS)**: {necessity.performance_shift:+.2f}',
        ]

    return '\n'.join(lines)


def _pn_label(pn: float) -> str:
    if pn >= 0.7:
        return 'i file chiave sono indispensabili per la risposta'
    if pn >= 0.3:
        return 'i file chiave contribuiscono significativamente alla risposta'
    return 'i file chiave hanno un impatto limitato sulla risposta'
