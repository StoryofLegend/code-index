from __future__ import annotations

import json
import logging
import os
from typing import Protocol

from llama_index.llms.groq import Groq

from codeindex_rag.evaluation.models import ChunkInput, MetricScore, RAGXplainScores

logger = logging.getLogger(__name__)

DEFAULT_EVAL_MODEL = 'openai/gpt-oss-120b'
DEFAULT_EVAL_FALLBACK_MODEL = 'moonshotai/kimi-k2-instruct-0905'
DEFAULT_EVAL_TIMEOUT = 60.0


class EvaluationError(RuntimeError):
    """Raised when the LLM evaluator cannot produce a usable score."""


class EvaluationTimeoutError(EvaluationError):
    """Raised when the LLM evaluator times out."""


class RAGEvaluator(Protocol):
    def evaluate(
        self,
        question: str,
        answer: str,
        chunks: list[ChunkInput],
    ) -> RAGXplainScores:
        """Return RAGXplain scores for the given RAG interaction."""


class GroqRAGEvaluator:
    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        fallback_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> None:
        self._api_key = api_key or os.getenv('GROQ_API_KEY')
        self._model = model or os.getenv('RAG_EVAL_MODEL', DEFAULT_EVAL_MODEL)
        fallback = fallback_model if fallback_model is not None else os.getenv('RAG_EVAL_FALLBACK_MODEL')
        self._fallback_model = fallback or DEFAULT_EVAL_FALLBACK_MODEL
        self._timeout_seconds = (
            timeout_seconds
            if timeout_seconds is not None
            else float(os.getenv('RAG_EVAL_TIMEOUT_SECONDS', str(DEFAULT_EVAL_TIMEOUT)))
        )

    def evaluate(
        self,
        question: str,
        answer: str,
        chunks: list[ChunkInput],
    ) -> RAGXplainScores:
        if not self._api_key:
            raise EvaluationError('GROQ_API_KEY is not configured for evaluation.')

        prompt = _build_eval_prompt(question, answer, chunks)
        last_error: Exception | None = None
        saw_timeout = False

        for model_name in self._candidate_models():
            try:
                llm = Groq(
                    model=model_name,
                    api_key=self._api_key,
                    temperature=0.0,
                    max_tokens=800,
                    timeout=self._timeout_seconds,
                )
                raw = llm.complete(prompt)
                text = getattr(raw, 'text', None) or str(raw)
                return _parse_scores(text.strip())
            except (EvaluationError, EvaluationTimeoutError):
                raise
            except Exception as error:
                last_error = error
                saw_timeout = saw_timeout or _looks_like_timeout(error)
                logger.warning('Evaluation failed with model %s: %s', model_name, error)

        if last_error is None:
            raise EvaluationError('No models were tried')
        if saw_timeout:
            raise EvaluationTimeoutError(f'Evaluator timed out: {last_error}') from last_error
        raise EvaluationError(f'Unable to evaluate: {last_error}') from last_error

    def _candidate_models(self) -> tuple[str, ...]:
        models: list[str] = []
        for m in (self._model, self._fallback_model):
            normalized = (m or '').strip()
            if normalized and normalized not in models:
                models.append(normalized)
        return tuple(models)


def _build_eval_prompt(question: str, answer: str, chunks: list[ChunkInput]) -> str:
    context = '\n\n'.join(f'FILE: {c.file_path}\n{c.text}' for c in chunks)
    return f"""Sei un giudice esperto di sistemi RAG (Retrieval-Augmented Generation).
Valuta la qualità della risposta generata rispetto al contesto recuperato e alla domanda.

DOMANDA: {question}

CONTESTO RECUPERATO:
{context}

RISPOSTA GENERATA:
{answer}

Restituisci SOLO un oggetto JSON valido con questa struttura (nessun altro testo):
{{
  "context_adherence": {{"score": <float 0.0-1.0>, "explanation": "<stringa>"}},
  "answer_relevancy": {{"score": <float 0.0-1.0>, "explanation": "<stringa>"}},
  "similarity": {{"score": <float 0.0-1.0>, "explanation": "<stringa>"}}
}}

Definizioni:
- context_adherence: 1.0 = ogni affermazione tracciabile al codice; 0.0 = allucinazioni.
- answer_relevancy: 1.0 = risposta pienamente pertinente; 0.0 = fuori tema.
- similarity: 1.0 = codice recuperato perfettamente allineato ai bisogni; 0.0 = non correlato."""


def _parse_scores(text: str) -> RAGXplainScores:
    start = text.find('{')
    end = text.rfind('}')
    if start == -1 or end == -1:
        raise EvaluationError(f'LLM did not return JSON: {text[:200]}')
    try:
        data = json.loads(text[start : end + 1])
        return RAGXplainScores(
            context_adherence=_parse_metric(data.get('context_adherence', {})),
            answer_relevancy=_parse_metric(data.get('answer_relevancy', {})),
            similarity=_parse_metric(data.get('similarity', {})),
        )
    except (json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        raise EvaluationError(f'Failed to parse evaluation scores: {exc}') from exc


def _parse_metric(data: object) -> MetricScore:
    if not isinstance(data, dict):
        raise EvaluationError(f'Expected dict for metric, got {type(data).__name__}')
    raw_score = data.get('score', 0.0)
    try:
        score = float(raw_score)
    except (TypeError, ValueError) as exc:
        raise EvaluationError(f'Invalid score value: {raw_score!r}') from exc
    return MetricScore(
        score=max(0.0, min(1.0, score)),
        explanation=str(data.get('explanation', '')),
    )


def _looks_like_timeout(error: Exception) -> bool:
    name = error.__class__.__name__.casefold()
    message = str(error).casefold()
    return 'timeout' in name or 'timed out' in message or 'timeout' in message
