from __future__ import annotations

import logging
import os
from typing import Protocol

from llama_index.core.prompts import PromptTemplate
from llama_index.llms.groq import Groq

from codeindex_rag.indexing.models import (
    ClonedRepository,
    IndexingJob,
    RepositorySummary,
    RepositorySummaryContext,
)

logger = logging.getLogger(__name__)

DEFAULT_SUMMARY_MODEL = 'openai/gpt-oss-120b'
SUMMARY_PROMPT = PromptTemplate(
    """
Sei un software architect esperto incaricato di creare un resoconto strutturato di una repository.
Usa solo le informazioni presenti nel contesto fornito. Non inventare file, dipendenze o pattern architetturali.

Regole:
- Scrivi i campi descrittivi in italiano.
- `languages`: massimo 6 linguaggi rilevanti.
- `entryPoints`: restituisci solo percorsi relativi a file.
- `keyDependencies`: restituisci solo nomi o coordinate di dipendenze concrete.
- `architecture`: descrivi pattern, moduli e responsabilità principali in modo conciso.
- `folderStructure`: riassumi la struttura delle cartelle visibili e il loro ruolo.
- Se un'informazione non è determinabile, usa una lista vuota oppure la stringa "Non determinabile".

Repository URL:
{repository_url}

Linguaggi rilevati automaticamente:
{detected_languages}

Dipendenze candidate rilevate automaticamente:
{dependency_candidates}

Directory tree rilevante:
{directory_tree}

README:
{readme_excerpt}

Manifest dipendenze:
{manifest_excerpts}

Possibili entry point:
{entry_point_excerpts}
"""
)


class SummaryGenerator(Protocol):
    def generate(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
        context: RepositorySummaryContext,
    ) -> RepositorySummary:
        """Generate a structured repository summary."""


class LlamaIndexGroqSummaryGenerator:
    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        fallback_model: str | None = None,
    ) -> None:
        self._api_key = api_key if api_key is not None else os.getenv('GROQ_API_KEY')
        self._model = model or os.getenv('RAG_SUMMARY_MODEL', DEFAULT_SUMMARY_MODEL)
        self._fallback_model = fallback_model
        if self._fallback_model is None:
            self._fallback_model = os.getenv('RAG_SUMMARY_FALLBACK_MODEL', '')

    def generate(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
        context: RepositorySummaryContext,
    ) -> RepositorySummary:
        if not self._api_key:
            raise RuntimeError('GROQ_API_KEY is not configured for summary generation.')

        candidate_models = self._candidate_models()
        prompt_args = context.prompt_args()
        prompt_args['repository_url'] = job.git_url

        last_error: Exception | None = None

        for model_name in candidate_models:
            try:
                llm = Groq(
                    model=model_name,
                    api_key=self._api_key,
                    temperature=0.0,
                    max_tokens=1_500,
                    timeout=60.0,
                    should_use_structured_outputs=True,
                )
                return llm.structured_predict(RepositorySummary, SUMMARY_PROMPT, **prompt_args)
            except Exception as error:
                last_error = error
                logger.warning(
                    'Summary generation failed for repo %s with model %s: %s',
                    repository.job_id,
                    model_name,
                    error,
                )

        if last_error is None:
            raise RuntimeError('No Groq summary model is configured.')
        raise RuntimeError(
            f'Unable to generate repository summary with Groq models {candidate_models}: {last_error}'
        ) from last_error

    def _candidate_models(self) -> tuple[str, ...]:
        models: list[str] = []

        for model_name in (self._model, self._fallback_model):
            normalized_name = (model_name or '').strip()
            if not normalized_name or normalized_name in models:
                continue
            models.append(normalized_name)

        return tuple(models)
