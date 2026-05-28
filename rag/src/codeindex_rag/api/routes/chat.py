from __future__ import annotations

import json
from typing import Annotated, Iterable

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse, StreamingResponse

from codeindex_rag.chat.llm import (
    ChatAnswerGenerator,
    GroqChatAnswerGenerator,
    LLMServiceError,
    LLMTimeoutError,
)
from codeindex_rag.chat.models import ChatRequest, ChatSource
from codeindex_rag.chat.retrieval import ChromaCodeRetriever, CodeRetriever, RetrievalError
from codeindex_rag.indexing.models import ErrorResponse

router = APIRouter(tags=['chat'])


def get_code_retriever() -> CodeRetriever:
    return ChromaCodeRetriever()


def get_chat_answer_generator() -> ChatAnswerGenerator:
    return GroqChatAnswerGenerator()


@router.post(
    '/chat',
    response_model=None,
    responses={
        status.HTTP_400_BAD_REQUEST: {'model': ErrorResponse},
        status.HTTP_404_NOT_FOUND: {'model': ErrorResponse},
        status.HTTP_502_BAD_GATEWAY: {'model': ErrorResponse},
        status.HTTP_503_SERVICE_UNAVAILABLE: {'model': ErrorResponse},
        status.HTTP_504_GATEWAY_TIMEOUT: {'model': ErrorResponse},
    },
)
def answer_chat_question(
    payload: ChatRequest,
    retriever: Annotated[CodeRetriever, Depends(get_code_retriever)],
    answer_generator: Annotated[ChatAnswerGenerator, Depends(get_chat_answer_generator)],
) -> StreamingResponse | JSONResponse:
    question = payload.last_user_question()
    if question is None:
        return _error(status.HTTP_400_BAD_REQUEST, 'invalid_question', 'Question must not be empty.')

    repo_id = str(payload.repo_id)
    try:
        chunks = retriever.retrieve(repo_id, question)
    except RetrievalError as error:
        return _error(status.HTTP_503_SERVICE_UNAVAILABLE, 'vector_store_error', str(error))

    if not chunks:
        return _error(status.HTTP_404_NOT_FOUND, 'no_relevant_context', 'No indexed context was found for this question.')

    try:
        answer = answer_generator.generate_answer(question, payload.messages, chunks)
    except LLMTimeoutError as error:
        return _error(status.HTTP_504_GATEWAY_TIMEOUT, 'llm_timeout', str(error))
    except LLMServiceError as error:
        return _error(status.HTTP_502_BAD_GATEWAY, 'llm_error', str(error))

    sources = [chunk.source for chunk in chunks]
    return StreamingResponse(
        _stream_answer(answer, sources),
        media_type='text/event-stream',
        headers={'Cache-Control': 'no-cache'},
    )


def _error(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={'error': code, 'message': message},
    )


def _stream_answer(answer: str, sources: list[ChatSource]) -> Iterable[str]:
    for chunk in _chunk_text(answer):
        yield _sse('token', chunk)
    yield _sse('sources', [source.model_dump(by_alias=True, exclude_none=True) for source in sources])


def _chunk_text(text: str, size: int = 80) -> Iterable[str]:
    for start in range(0, len(text), size):
        yield text[start : start + size]


def _sse(event: str, data: object) -> str:
    return f'event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n'
