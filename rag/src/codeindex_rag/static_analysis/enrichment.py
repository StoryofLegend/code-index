from __future__ import annotations

import logging
import os
from typing import Protocol

from llama_index.core.prompts import PromptTemplate
from llama_index.llms.groq import Groq
from pydantic import BaseModel

logger = logging.getLogger(__name__)

# FIX
DEFAULT_ENRICHMENT_MODEL = 'llama-3.3-70b-versatile'

ENRICHMENT_PROMPT = PromptTemplate(
    """
Sei un esperto di code review e sicurezza del software.
Ti vengono forniti dei findings di analisi statica su una codebase.
Per ciascun finding fornisci:
- explanation: spiegazione comprensibile del problema, perché è rilevante e quale rischio comporta
- suggested_fix: suggerimento concreto e pratico per risolvere il problema

Regole:
- Scrivi in italiano.
- Mantieni il riferimento esatto a file e riga di ogni finding.
- Sii conciso ma preciso: max 3 frasi per explanation, max 3 frasi per suggested_fix.
- Se il finding è un falso positivo probabile, indicalo nell'explanation.
- Non inventare contesto non presente nei findings.

Findings da analizzare:
{findings_text}
"""
)


class EnrichedFinding(BaseModel):
    severity: str
    category: str
    file_path: str
    line: int
    description: str
    explanation: str
    suggested_fix: str


class EnrichedFindingList(BaseModel):
    """Wrapper necessario per structured_predict su lista."""
    items: list[EnrichedFinding]


class FindingsEnricher(Protocol):
    def enrich(
        self,
        findings: list[dict],
    ) -> list[EnrichedFinding]:
        """Arricchisce una lista di raw findings con explanation e suggested_fix."""


class GroqFindingsEnricher:
    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        fallback_model: str | None = None,
    ) -> None:
        self._api_key = api_key or os.getenv('GROQ_API_KEY')
        self._model = model or os.getenv('RAG_SUMMARY_MODEL', DEFAULT_ENRICHMENT_MODEL)
        self._fallback_model = (
            fallback_model
            or os.getenv('RAG_SUMMARY_FALLBACK_MODEL', '')
        )
        # Riusa le stesse env var del summary generator:
        # RAG_SUMMARY_MODEL e RAG_SUMMARY_FALLBACK_MODEL sono già configurate

    def enrich(self, findings: list[dict]) -> list[EnrichedFinding]:
        if not self._api_key:
            raise RuntimeError('GROQ_API_KEY is not configured for findings enrichment.')

        findings_text = self._format_findings(findings)
        candidate_models = self._candidate_models()
        last_error: Exception | None = None

        for model_name in candidate_models:
            try:
                llm = Groq(
                    model=model_name,
                    api_key=self._api_key,
                    temperature=0.0,
                    max_tokens=2_000,
                    timeout=60.0,
                    should_use_structured_outputs=True,
                )
                result: EnrichedFindingList = llm.structured_predict(
                    EnrichedFindingList,
                    ENRICHMENT_PROMPT,
                    findings_text=findings_text,
                )
                return result.items
            except Exception as error:
                last_error = error
                logger.warning(
                    'Findings enrichment failed with model %s: %s',
                    model_name,
                    error,
                )

        if last_error is None:
            raise RuntimeError(f'Unable to enrich findings with Groq models {candidate_models}')
        raise RuntimeError(
            f'Unable to enrich findings with Groq models {candidate_models}: {last_error}'
        ) from last_error

    def _format_findings(self, findings: list[dict]) -> str:
        lines = []
        for i, f in enumerate(findings, start=1):
            lines.append(
                f"[{i}] severity={f['severity']} category={f['category']} "
                f"file={f['file_path']} line={f['line']}\n"
                f"    {f['description']}"
            )
        return '\n'.join(lines)

    def _candidate_models(self) -> tuple[str, ...]:
        models: list[str] = []
        for name in (self._model, self._fallback_model):
            normalized = (name or '').strip()
            if normalized and normalized not in models:
                models.append(normalized)
        return tuple(models)
