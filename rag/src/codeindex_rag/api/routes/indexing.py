from __future__ import annotations

from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, status
from fastapi.responses import JSONResponse

from codeindex_rag.indexing.git_urls import is_valid_git_repository_url
from codeindex_rag.indexing.jobs import BackgroundIndexingDispatcher, IndexingDispatcher
from codeindex_rag.indexing.models import (
    ErrorResponse,
    IndexAcceptedResponse,
    IndexRequest,
    IndexingJob,
)

router = APIRouter(tags=['indexing'])

_dispatcher = BackgroundIndexingDispatcher()


def get_indexing_dispatcher() -> IndexingDispatcher:
    return _dispatcher


@router.post(
    '/index',
    status_code=status.HTTP_202_ACCEPTED,
    response_model=IndexAcceptedResponse,
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            'model': ErrorResponse,
            'description': 'The provided git_url is not a valid Git repository URL.',
        }
    },
)
def enqueue_indexing_job(
    payload: IndexRequest,
    background_tasks: BackgroundTasks,
    dispatcher: Annotated[IndexingDispatcher, Depends(get_indexing_dispatcher)],
) -> IndexAcceptedResponse | JSONResponse:
    if not is_valid_git_repository_url(payload.git_url):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=ErrorResponse(error='invalid_git_url').model_dump(),
        )

    job = IndexingJob.from_request(payload, job_id=str(uuid4()))
    dispatcher.dispatch(background_tasks, job)

    return IndexAcceptedResponse(job_id=job.job_id)
