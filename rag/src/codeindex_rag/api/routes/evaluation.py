from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse

from codeindex_rag.evaluation.feature_analysis import analyze_features
from codeindex_rag.evaluation.models import EvaluationReport, EvaluationRequest
from codeindex_rag.evaluation.necessity import compute_necessity
from codeindex_rag.evaluation.ragxplain import (
    EvaluationError,
    EvaluationTimeoutError,
    GroqRAGEvaluator,
    RAGEvaluator,
)
from codeindex_rag.evaluation.report import build_report
from codeindex_rag.indexing.models import ErrorResponse

router = APIRouter(tags=['evaluation'])


def get_rag_evaluator() -> RAGEvaluator:
    return GroqRAGEvaluator()


@router.post(
    '/evaluate',
    response_model=EvaluationReport,
    responses={
        status.HTTP_400_BAD_REQUEST: {'model': ErrorResponse},
        status.HTTP_502_BAD_GATEWAY: {'model': ErrorResponse},
        status.HTTP_504_GATEWAY_TIMEOUT: {'model': ErrorResponse},
    },
)
def evaluate_rag(
    payload: EvaluationRequest,
    evaluator: Annotated[RAGEvaluator, Depends(get_rag_evaluator)],
) -> EvaluationReport | JSONResponse:
    if not payload.chunks:
        return _error(status.HTTP_400_BAD_REQUEST, 'no_chunks', 'At least one chunk must be provided.')

    try:
        ragxplain_scores = evaluator.evaluate(payload.question, payload.answer, payload.chunks)
    except EvaluationTimeoutError as error:
        return _error(status.HTTP_504_GATEWAY_TIMEOUT, 'eval_timeout', str(error))
    except EvaluationError as error:
        return _error(status.HTTP_502_BAD_GATEWAY, 'eval_error', str(error))

    feature_analysis = analyze_features(payload.question, payload.chunks)
    necessity = compute_necessity(payload.answer, payload.chunks) if payload.run_necessity else None

    return build_report(payload, ragxplain_scores, feature_analysis, necessity)


def _error(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={'error': code, 'message': message},
    )
