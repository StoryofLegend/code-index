from __future__ import annotations

import logging
import os
from typing import Protocol

from llama_index.llms.groq import Groq

from codeindex_rag.chat.models import ChatMessage, RetrievedChunk

logger = logging.getLogger(__name__)

DEFAULT_CHAT_MODEL = 'moonshotai/kimi-k2-instruct-0905'
DEFAULT_CHAT_FALLBACK_MODEL = 'openai/gpt-oss-120b'
DEFAULT_CHAT_TIMEOUT_SECONDS = 60.0


class LLMServiceError(RuntimeError):
    """Raised when the LLM provider cannot generate a usable answer."""


class LLMTimeoutError(LLMServiceError):
    """Raised when the LLM provider times out."""


class ChatAnswerGenerator(Protocol):
    def generate_answer(
        self,
        question: str,
        messages: list[ChatMessage],
        chunks: list[RetrievedChunk],
    ) -> str:
        """Generate an answer grounded in retrieved chunks."""


class GroqChatAnswerGenerator:
    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        fallback_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> None:
        self._api_key = api_key or os.getenv('GROQ_API_KEY')
        self._model = model or os.getenv('RAG_CHAT_MODEL', DEFAULT_CHAT_MODEL)
        fallback = fallback_model if fallback_model is not None else os.getenv('RAG_CHAT_FALLBACK_MODEL')
        self._fallback_model = fallback or DEFAULT_CHAT_FALLBACK_MODEL
        self._timeout_seconds = (
            timeout_seconds
            if timeout_seconds is not None
            else float(os.getenv('RAG_CHAT_TIMEOUT_SECONDS', str(DEFAULT_CHAT_TIMEOUT_SECONDS)))
        )

    def generate_answer(
        self,
        question: str,
        messages: list[ChatMessage],
        chunks: list[RetrievedChunk],
    ) -> str:
        if not self._api_key:
            raise LLMServiceError('GROQ_API_KEY is not configured for chat generation.')

        prompt = _build_chat_prompt(question, messages, chunks)
        last_error: Exception | None = None
        saw_timeout = False

        for model_name in self._candidate_models():
            try:
                llm = Groq(
                    model=model_name,
                    api_key=self._api_key,
                    temperature=0.1,
                    max_tokens=1_200,
                    timeout=self._timeout_seconds,
                )
                response = llm.complete(prompt)
                text = _response_text(response)
                if not text:
                    raise LLMServiceError('LLM returned an empty answer.')
                return text
            except Exception as error:
                last_error = error
                saw_timeout = saw_timeout or _looks_like_timeout(error)
                logger.warning('Chat generation failed with model %s: %s', model_name, error)

        if last_error is None:
            raise LLMServiceError('No LLM model is configured.')
        if saw_timeout:
            raise LLMTimeoutError(f'LLM timed out: {last_error}') from last_error
        raise LLMServiceError(f'Unable to generate chat answer: {last_error}') from last_error

    def _candidate_models(self) -> tuple[str, ...]:
        models: list[str] = []
        for model_name in (self._model, self._fallback_model):
            normalized = (model_name or '').strip()
            if normalized and normalized not in models:
                models.append(normalized)
        return tuple(models)


def _build_chat_prompt(
    question: str,
    messages: list[ChatMessage],
    chunks: list[RetrievedChunk],
) -> str:
    context = '\n\n'.join(
        [
            (
                f"FILE: {chunk.source.file_path}"
                f"{_line_suffix(chunk)}\n"
                f"{chunk.text}"
            )
            for chunk in chunks
        ]
    )
    recent_history = '\n'.join(
        f'{message.role}: {message.content.strip()}'
        for message in messages[-8:]
        if message.content.strip()
    )

    return f"""Sei un assistente per sviluppatori che risponde su una repository indicizzata.
Usa solo il contesto recuperato dal codice. Se il contesto non basta, dillo chiaramente.
Rispondi in italiano, in modo tecnico ma conciso, e cita i file rilevanti nel testo quando utile.

CONTESTO RECUPERATO:
{context}

CRONOLOGIA RECENTE:
{recent_history or 'Nessuna cronologia precedente.'}

DOMANDA:
{question}
"""


def _line_suffix(chunk: RetrievedChunk) -> str:
    start = chunk.source.start_line
    end = chunk.source.end_line
    if start is None and end is None:
        return ''
    if start is not None and end is not None:
        return f' righe {start}-{end}'
    if start is not None:
        return f' riga {start}'
    return f' fino a riga {end}'


def _response_text(response: object) -> str:
    text = getattr(response, 'text', None)
    if isinstance(text, str):
        return text.strip()
    return str(response).strip()


def _looks_like_timeout(error: Exception) -> bool:
    name = error.__class__.__name__.casefold()
    message = str(error).casefold()
    return 'timeout' in name or 'timed out' in message or 'timeout' in message
