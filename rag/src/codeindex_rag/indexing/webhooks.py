from __future__ import annotations


from typing import Protocol

import httpx

from codeindex_rag.indexing.models import IndexingJob, RepositorySummary


class IndexingWebhookClient(Protocol):
    def send_cloning_started(self, job: IndexingJob) -> None:
        """Notify Next.js that the cloning phase has started."""

    def send_summarizing_started(self, job: IndexingJob, commit_sha: str) -> None:
        """Notify Next.js that cloning finished and summarizing can begin."""

    def send_embedding_started(
        self,
        job: IndexingJob,
        summary: RepositorySummary,
    ) -> None:
        """Notify Next.js that summary generation finished and embedding can begin."""

    def send_error(self, job: IndexingJob, error_message: str) -> None:
        """Notify Next.js that the indexing job failed."""
    
    def send_embedding_progress(self, job: IndexingJob, progress: int) -> None:
        """Notify Next.js of embedding progress (0-100)."""

    def send_ready(self, job: IndexingJob, chunk_count: int) -> None:
        """Notify Next.js that the repository is fully indexed and ready."""

class HttpIndexingWebhookClient:
    def __init__(self, timeout_seconds: float = 10.0) -> None:
        self._timeout_seconds = timeout_seconds

    def send_cloning_started(self, job: IndexingJob) -> None:
        self._post(
            job,
            {
                'repo_id': job.repo_id,
                'status': 'cloning',
                'progress': 0,
            },
        )

    def send_summarizing_started(self, job: IndexingJob, commit_sha: str) -> None:
        self._post(
            job,
            {
                'repo_id': job.repo_id,
                'status': 'summarizing',
                'progress': 0,
                'commit_id': commit_sha,
            },
        )

    def send_embedding_started(
        self,
        job: IndexingJob,
        summary: RepositorySummary,
    ) -> None:
        self._post(
            job,
            {
                'repo_id': job.repo_id,
                'status': 'embedding',
                'progress': 0,
                'summary': summary.to_webhook_payload(),
            },
        )

    def send_error(self, job: IndexingJob, error_message: str) -> None:
        self._post(
            job,
            {
                'repo_id': job.repo_id,
                'status': 'error',
                'progress': 0,
                'error_message': error_message,
            },
        )

    def _post(self, job: IndexingJob, payload: dict[str, object]) -> None:
        body: dict[str, object] = dict(payload)
        if job.index_run_id:
            body['index_run_id'] = job.index_run_id
        response = httpx.post(
            job.webhook_url,
            json=body,
            headers={'X-Webhook-Secret': job.webhook_secret},
            timeout=self._timeout_seconds,
        )
        response.raise_for_status()
    
    def send_embedding_progress(self, job: IndexingJob, progress: int) -> None:
        self._post(
            job,
            {
                "repo_id": job.repo_id,
                "status": "embedding",
                "progress": max(0, min(100, progress)),
            },
        )

    def send_ready(self, job: IndexingJob, chunk_count: int) -> None:
        self._post(
            job,
            {
                "repo_id": job.repo_id,
                "status": "ready",
                "progress": 100,
                "chunk_count": chunk_count,
            },
        )

