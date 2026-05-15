from __future__ import annotations
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from typing import Literal
from codeindex_rag.static_analysis.pipeline import StaticAnalysisPipeline

router = APIRouter(tags=["static_analysis"])
_pipeline = StaticAnalysisPipeline()

class StaticAnalysisRequest(BaseModel):
    repo_id: str
    target: Literal["repo", "file"]
    file_path: str | None = None

class StaticAnalysisFinding(BaseModel):
    severity: Literal["critical", "high", "medium", "low", "info"]
    category: str
    file_path: str
    line: int
    description: str

class StaticAnalysisResponse(BaseModel):
    findings: list[StaticAnalysisFinding]
    analyzed_files: int
    analyzed_lines: int

@router.post(
    "/static-analysis",
    status_code=status.HTTP_200_OK,
    response_model=StaticAnalysisResponse,
)
def run_static_analysis(payload: StaticAnalysisRequest) -> StaticAnalysisResponse:
    # Validazione semantica
    if payload.target == "file" and not payload.file_path:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="file_path is required when target is 'file'",
        )

    try:
        result = _pipeline.run(
            repo_id=payload.repo_id,
            target=payload.target,
            file_path=payload.file_path,
        )
    except RepositoryNotIndexedError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="repository_not_indexed",
        )

    return StaticAnalysisResponse(
        findings=result.findings,
        analyzed_files=result.analyzed_files,
        analyzed_lines=result.analyzed_lines,
    )
