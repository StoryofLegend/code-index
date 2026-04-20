from __future__ import annotations

import logging
from typing import Protocol

from fastapi import BackgroundTasks

from codeindex_rag.indexing.models import IndexingJob

logger = logging.getLogger(__name__)


class IndexingDispatcher(Protocol):
    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        """Schedule a validated indexing job without blocking the HTTP response."""


class BackgroundIndexingDispatcher:
    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        background_tasks.add_task(run_indexing_job, job)


def run_indexing_job(job: IndexingJob) -> None:
    logger.info('Accepted indexing job %s for repo %s (%s)', job.job_id, job.repo_id, job.git_url)
