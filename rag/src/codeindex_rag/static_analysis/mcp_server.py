from __future__ import annotations

import asyncio
import json
import logging

from mcp.server import Server  # pylint: disable=import-error
from mcp.server.stdio import stdio_server  # pylint: disable=import-error
from mcp import types  # pylint: disable=import-error

from codeindex_rag.static_analysis.pipeline import StaticAnalysisPipeline, RepositoryNotIndexedError
from codeindex_rag.static_analysis.enrichment import GroqFindingsEnricher

logger = logging.getLogger(__name__)

app = Server("static-analysis")
_pipeline = StaticAnalysisPipeline()
_enricher = GroqFindingsEnricher()


@app.list_tools()
async def list_tools() -> list[types.Tool]:
    return [
        types.Tool(
            name="run_static_analysis",
            description="Esegue analisi statica su un repository o file indicizzato in ChromaDB, con enrichment AI dei findings.",
            inputSchema={
                "type": "object",
                "properties": {
                    "repo_id": {
                        "type": "string",
                        "description": "ID del repository da analizzare",
                    },
                    "target": {
                        "type": "string",
                        "enum": ["repo", "file"],
                        "description": "Scope dell'analisi: intero repo o singolo file",
                    },
                    "file_path": {
                        "type": "string",
                        "description": "Percorso del file (obbligatorio se target='file')",
                    },
                },
                "required": ["repo_id", "target"],
            },
        )
    ]


@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[types.TextContent]:
    if name != "run_static_analysis":
        raise ValueError(f"Unknown tool: {name}")

    repo_id: str = arguments.get("repo_id", "")
    target: str = arguments.get("target", "")
    file_path: str | None = arguments.get("file_path") or None

    # Validazione
    if not repo_id:
        return [types.TextContent(type="text", text=json.dumps({"error": "repo_id_required"}))]
    if target not in ("repo", "file"):
        return [types.TextContent(type="text", text=json.dumps({"error": "invalid_target"}))]
    if target == "file" and not file_path:
        return [types.TextContent(type="text", text=json.dumps({"error": "file_path_required_for_file_target"}))]

    # Pipeline
    try:
        result = _pipeline.run(repo_id=repo_id, target=target, file_path=file_path)
    except RepositoryNotIndexedError:
        return [types.TextContent(type="text", text=json.dumps({"error": "repository_not_indexed"}))]
    except Exception as exc:
        logger.exception("Pipeline error: %s", exc)
        return [types.TextContent(type="text", text=json.dumps({"error": "pipeline_error", "detail": str(exc)}))]

    # Nessun finding
    if not result.findings:
        return [types.TextContent(type="text", text=json.dumps({
            "findings": [],
            "summary": f"Nessuna anomalia rilevata. Analizzati {result.analyzed_files} file.",
            "analyzed_files": result.analyzed_files,
            "analyzed_lines": result.analyzed_lines,
        }))]

    # Enrichment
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
        return [types.TextContent(type="text", text=json.dumps({"error": "enrichment_error", "detail": str(exc)}))]

    critical = sum(1 for f in enriched if f.severity == "critical")
    high = sum(1 for f in enriched if f.severity == "high")

    return [types.TextContent(type="text", text=json.dumps({
        "findings": [f.model_dump() for f in enriched],
        "summary": f"Trovati {len(enriched)} findings ({critical} critical, {high} high) su {result.analyzed_files} file.",
        "analyzed_files": result.analyzed_files,
        "analyzed_lines": result.analyzed_lines,
    }))]


if __name__ == "__main__":
    asyncio.run(stdio_server(app))
