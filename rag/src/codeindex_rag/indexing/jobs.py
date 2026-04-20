from __future__ import annotations

import logging
from typing import Protocol

from fastapi import BackgroundTasks

from codeindex_rag.indexing.models import IndexingJob
from codeindex_rag.indexing.pipeline import IndexingPipeline, RepositoryIndexingPipeline

logger = logging.getLogger(__name__)


class IndexingDispatcher(Protocol):
    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        """Schedule a validated indexing job without blocking the HTTP response."""


class BackgroundIndexingDispatcher:
    def __init__(self, pipeline: IndexingPipeline | None = None) -> None:
        self._pipeline = pipeline or RepositoryIndexingPipeline()

    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        background_tasks.add_task(run_indexing_job, job, self._pipeline)


def run_indexing_job(job: IndexingJob, pipeline: IndexingPipeline | None = None) -> None:
    logger.info('Accepted indexing job %s for repo %s (%s)', job.job_id, job.repo_id, job.git_url)
    active_pipeline = pipeline or RepositoryIndexingPipeline()
    active_pipeline.run(job)
