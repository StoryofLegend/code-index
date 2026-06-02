from __future__ import annotations

import logging
import os
from typing import Literal

import chromadb
from chromadb.config import Settings
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from codeindex_rag.static_analysis.pipeline import StaticAnalysisPipeline, RepositoryNotIndexedError
from codeindex_rag.static_analysis.enrichment import GroqFindingsEnricher

try:
    from chromadb.errors import InvalidCollectionException
except ImportError:  # ChromaDB >= 1.x renamed this exception.
    from chromadb.errors import NotFoundError as InvalidCollectionException


def get_chroma_client():
    return chromadb.HttpClient(
        host=os.getenv("CHROMA_HOST", "localhost"),
        port=int(os.getenv("CHROMA_PORT", "8001")),
        settings=Settings(anonymized_telemetry=False),
    )


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mcp", tags=["mcp"])

_pipeline = StaticAnalysisPipeline()
_enricher = GroqFindingsEnricher()


# ── Request / Response ────────────────────────────────────────────────────────

class RunStaticAnalysisInput(BaseModel):
    repo_id: str
    target: Literal["repo", "file"]
    file_path: str | None = None


class EnrichedFindingOut(BaseModel):
    severity: str
    category: str
    file_path: str
    line: int
    description: str
    explanation: str
    suggested_fix: str


class RunStaticAnalysisOutput(BaseModel):
    findings: list[EnrichedFindingOut]
    summary: str
    analyzed_files: int
    analyzed_lines: int


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post(
    "/tools/run_static_analysis",
    response_model=RunStaticAnalysisOutput,
    status_code=status.HTTP_200_OK,
)
def run_static_analysis_tool(payload: RunStaticAnalysisInput) -> RunStaticAnalysisOutput:
    """
    Endpoint HTTP che espone il tool MCP run_static_analysis.
    Stesso contratto del tool stdio: input/output identici.
    """
    if payload.target == "file" and not payload.file_path:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="file_path_required_for_file_target",
        )

    try:
        result = _pipeline.run(
            repo_id=payload.repo_id,
            target=payload.target,
            file_path=payload.file_path,
        )

    except InvalidCollectionException as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="repository_not_indexed",
        ) from exc

    except RepositoryNotIndexedError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="repository_not_indexed",
        ) from exc
    except Exception as exc:
        logger.exception("Pipeline error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="pipeline_error",
        ) from exc

    if not result.findings:
        return RunStaticAnalysisOutput(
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

    try:
        enriched = _enricher.enrich(raw_dicts)
    except Exception as exc:
        logger.exception("Enrichment error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="enrichment_error",
        ) from exc

    critical = sum(1 for f in enriched if f.severity == "critical")
    high = sum(1 for f in enriched if f.severity == "high")

    return RunStaticAnalysisOutput(
        findings=[EnrichedFindingOut(**f.model_dump()) for f in enriched],
        summary=f"Trovati {len(enriched)} findings ({critical} critical, {high} high) su {result.analyzed_files} file.",
        analyzed_files=result.analyzed_files,
        analyzed_lines=result.analyzed_lines,
    )


@router.get("/repos/{repo_id}/files", status_code=status.HTTP_200_OK)
def list_repo_files(repo_id: str) -> dict:
    try:
        client = get_chroma_client()
        collection = client.get_collection(f"repo_{repo_id}")
    except Exception as exc:
        raise HTTPException(status_code=404, detail="repository_not_indexed") from exc

    results = collection.get(include=["metadatas"])
    file_paths = sorted({m["file_path"] for m in results["metadatas"] if m.get("file_path")})
    return {"files": file_paths}
