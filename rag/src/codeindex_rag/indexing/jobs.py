from __future__ import annotations

import logging
import multiprocessing
from typing import Protocol

from fastapi import BackgroundTasks

from codeindex_rag.indexing.models import IndexingJob
from codeindex_rag.indexing.pipeline import IndexingPipeline, RepositoryIndexingPipeline
from codeindex_rag.indexing.security import (
    ControlledIndexingError,
    IndexingDeadline,
    IndexingLimits,
)
from codeindex_rag.indexing.webhooks import HttpIndexingWebhookClient

logger = logging.getLogger(__name__)
PROCESS_TERMINATION_GRACE_SECONDS = 5.0


class IndexingDispatcher(Protocol):
    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        """Schedule a validated indexing job without blocking the HTTP response."""


class BackgroundIndexingDispatcher:
    def __init__(self, pipeline: IndexingPipeline | None = None) -> None:
        self._pipeline = pipeline

    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        background_tasks.add_task(run_indexing_job, job, self._pipeline)


def run_indexing_job(job: IndexingJob, pipeline: IndexingPipeline | None = None) -> None:
    logger.info('Accepted indexing job %s for repo %s (%s)', job.job_id, job.repo_id, job.git_url)
    if pipeline is not None:
        pipeline.run(job)
        return

    _run_indexing_job_in_supervised_process(job)


def _run_indexing_job_in_supervised_process(job: IndexingJob) -> None:
    limits = IndexingLimits.from_env()
    deadline = IndexingDeadline(limits.timeout_seconds)
    process = multiprocessing.Process(
        target=_run_indexing_job_child,
        args=(job,),
        name=f'codeindex-rag-indexing-{job.job_id}',
    )
    process.start()
    try:
        process_timeout = deadline.remaining_seconds('indexing_process')
    except ControlledIndexingError as error:
        _terminate_process(process)
        logger.warning(
            'Terminated indexing job %s for repo %s before worker join: %s',
            job.job_id,
            job.repo_id,
            error.technical_details,
        )
        _notify_timeout(job, error)
        raise

    process.join(timeout=process_timeout)

    if process.is_alive():
        _terminate_process(process)
        timeout_error = deadline.timeout_error('indexing_process')
        logger.warning(
            'Terminated indexing job %s for repo %s after timeout: %s',
            job.job_id,
            job.repo_id,
            timeout_error.technical_details,
        )
        _notify_timeout(job, timeout_error)
        raise timeout_error

    if process.exitcode not in (0, None):
        raise RuntimeError(
            f'Indexing job {job.job_id} failed in worker process with exit code {process.exitcode}'
        )


def _run_indexing_job_child(job: IndexingJob) -> None:
    RepositoryIndexingPipeline().run(job)


def _terminate_process(process: multiprocessing.Process) -> None:
    process.terminate()
    process.join(timeout=PROCESS_TERMINATION_GRACE_SECONDS)

    if process.is_alive() and hasattr(process, 'kill'):
        process.kill()
        process.join(timeout=PROCESS_TERMINATION_GRACE_SECONDS)


def _notify_timeout(job: IndexingJob, error: ControlledIndexingError) -> None:
    try:
        HttpIndexingWebhookClient().send_error(job, error.user_message)
    except Exception:
        logger.exception('Failed to send timeout webhook for job %s', job.job_id)
