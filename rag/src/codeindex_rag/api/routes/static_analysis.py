from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from typing import Literal

from codeindex_rag.static_analysis.pipeline import StaticAnalysisPipeline, RepositoryNotIndexedError
from codeindex_rag.static_analysis.enrichment import GroqFindingsEnricher

router = APIRouter(tags=["static_analysis"])

_pipeline = StaticAnalysisPipeline()
_enricher = GroqFindingsEnricher()  # ← mancava l'istanza


class StaticAnalysisRequest(BaseModel):
    repo_id: str
    target: Literal["repo", "file"]
    file_path: str | None = None


class StaticAnalysisFindingEnriched(BaseModel):
    severity: str
    category: str
    file_path: str
    line: int
    description: str
    explanation: str
    suggested_fix: str


class StaticAnalysisResponse(BaseModel):
    findings: list[StaticAnalysisFindingEnriched]  # ← era list[StaticAnalysisFinding], tipo sbagliato
    summary: str
    analyzed_files: int
    analyzed_lines: int


@router.post(
    "/static-analysis",
    status_code=status.HTTP_200_OK,
    response_model=StaticAnalysisResponse,
)
def run_static_analysis(payload: StaticAnalysisRequest) -> StaticAnalysisResponse:
    if payload.target == "file" and not payload.file_path:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="file_path is required when target is 'file'",
        )

    try:
        result = _pipeline.run(   # ← variabile rinominata `result` ovunque, non `raw_result`
            repo_id=payload.repo_id,
            target=payload.target,
            file_path=payload.file_path,
        )
    except RepositoryNotIndexedError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="repository_not_indexed",
        ) from exc

    if not result.findings:
        return StaticAnalysisResponse(
            findings=[],
            summary=f"Nessuna anomalia rilevata. Analizzati {result.analyzed_files} file.",
            analyzed_files=result.analyzed_files,
            analyzed_lines=result.analyzed_lines,
        )

    raw_dicts = [
        {
            "severity": f.severity,
            "category": f.category,
            "file_path": f.file_path,
            "line": f.line,
            "description": f.description,
        }
        for f in result.findings
    ]

    enriched = _enricher.enrich(raw_dicts)

    critical = sum(1 for f in enriched if f.severity == "critical")
    high = sum(1 for f in enriched if f.severity == "high")

    return StaticAnalysisResponse(
        findings=[StaticAnalysisFindingEnriched(**f.model_dump()) for f in enriched],
        summary=f"Trovati {len(enriched)} findings ({critical} critical, {high} high) su {result.analyzed_files} file.",
        analyzed_files=result.analyzed_files,
        analyzed_lines=result.analyzed_lines,
    )
