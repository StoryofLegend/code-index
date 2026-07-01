from __future__ import annotations

import logging
import threading
from queue import Empty, Queue
from typing import Callable, Protocol, TypeVar

from git.exc import GitCommandError

from codeindex_rag.indexing.git_provider import GitProvider, GitPythonProvider
from codeindex_rag.indexing.models import IndexingJob
from codeindex_rag.indexing.summary_context import RepositorySummaryContextBuilder
from codeindex_rag.indexing.summary_generation import (
    LlamaIndexGroqSummaryGenerator,
    SummaryGenerator,
)
from codeindex_rag.indexing.webhooks import HttpIndexingWebhookClient, IndexingWebhookClient
from codeindex_rag.indexing.chunking import RepositoryChunkingService, ChunkingService
from codeindex_rag.indexing.embedding import ChromaEmbeddingService, EmbeddingService
from codeindex_rag.indexing.security import (
    ControlledIndexingError,
    IndexingDeadline,
    IndexingLimits,
    calculate_repository_usage,
    validate_repository_usage,
)

logger = logging.getLogger(__name__)

DEFAULT_EMBEDDING_PROGRESS_BATCH_WEBHOOK = 10
T = TypeVar('T')


class IndexingPipeline(Protocol):
    def run(self, job: IndexingJob) -> None:
        """Execute the indexing workflow for a single job."""


class RepositoryIndexingPipeline:  # pylint: disable=too-many-instance-attributes
    def __init__(  # pylint: disable=too-many-arguments,too-many-positional-arguments
        self,
        git_provider: GitProvider | None = None,
        webhook_client: IndexingWebhookClient | None = None,
        summary_context_builder: RepositorySummaryContextBuilder | None = None,
        summary_generator: SummaryGenerator | None = None,
        chunking_service: ChunkingService | None = None,
        embedding_service: EmbeddingService | None = None,
        limits: IndexingLimits | None = None,
    ) -> None:
        self._git_provider = git_provider or GitPythonProvider()
        self._webhook_client = webhook_client or HttpIndexingWebhookClient()
        self._summary_context_builder = summary_context_builder or RepositorySummaryContextBuilder()
        self._summary_generator = summary_generator or LlamaIndexGroqSummaryGenerator()
        self._chunking_service = chunking_service or RepositoryChunkingService()
        self._embedding_service = embedding_service
        self._limits = limits or IndexingLimits.from_env()

    def run(self, job: IndexingJob) -> None:  # pylint: disable=too-many-statements
        deadline = IndexingDeadline(self._limits.timeout_seconds)
        timeout_event = threading.Event()
        self._send_cloning_started(job)

        try:
            deadline.check('cloning')
            cloned_repository = self._run_with_deadline(
                deadline,
                'cloning',
                lambda: self._git_provider.clone(job),
                timeout_event,
            )
            usage = self._run_with_deadline(
                deadline,
                'repository_usage_scan',
                lambda: calculate_repository_usage(cloned_repository),
                timeout_event,
            )
            validate_repository_usage(usage, self._limits)
            deadline.check('repository_limit_validation')
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_clone_failure(error))
            raise

        logger.info(
            'Cloned repo %s at %s with %s candidate files into %s '
            '(repository_bytes=%s, indexable_bytes=%s)',
            job.repo_id,
            cloned_repository.commit_sha,
            len(cloned_repository.indexable_files),
            cloned_repository.repository_path,
            usage.repository_bytes,
            usage.indexable_bytes,
        )

        try:
            deadline.check('summarizing_webhook')
            self._webhook_client.send_summarizing_started(job, cloned_repository.commit_sha)
            deadline.check('summarizing_webhook')
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_indexing_failure(error))
            raise

        try:
            summary_context = self._run_with_deadline(
                deadline,
                'summary_context',
                lambda: self._summary_context_builder.build(cloned_repository),
                timeout_event,
            )
            summary = self._run_with_deadline(
                deadline,
                'summary_generation',
                lambda: self._summary_generator.generate(job, cloned_repository, summary_context),
                timeout_event,
            )
            # Placeholder phase: frontend can reveal the summary while embedding is not implemented yet.
            # self._webhook_client.send_embedding_started(job, summary)
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_summary_failure(error))
            raise

        try:
            chunks = self._run_with_deadline(
                deadline,
                'chunking',
                lambda: self._chunking_service.build_chunks(job, cloned_repository),
                timeout_event,
            )
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_chunking_failure(error))
            raise
        logger.info("Built %d chunks for repo %s", len(chunks), job.repo_id)

        try:
            deadline.check('embedding_webhook')
            self._webhook_client.send_embedding_started(job, summary)
            deadline.check('embedding_webhook')
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_indexing_failure(error))
            raise

        last_reported_pct = -1

        def _on_progress(pct: int) -> None:
            nonlocal last_reported_pct
            if timeout_event.is_set():
                raise deadline.timeout_error('embedding')
            deadline.check('embedding')
            # Invia webhook solo ogni N punti percentuale per non saturare il bus
            if pct - last_reported_pct >= DEFAULT_EMBEDDING_PROGRESS_BATCH_WEBHOOK:
                try:
                    self._webhook_client.send_embedding_progress(job, pct)
                except Exception:
                    logger.warning(
                        "Failed to send embedding progress webhook for job %s at %d%%",
                        job.job_id,
                        pct,
                    )
                last_reported_pct = pct

        try:
            embedding_service = self._embedding_service or ChromaEmbeddingService()
            chunk_count = self._run_with_deadline(
                deadline,
                'embedding',
                lambda: embedding_service.embed_and_store(
                    repo_id=job.repo_id,
                    chunks=chunks,
                    progress_callback=_on_progress,
                ),
                timeout_event,
            )
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_embedding_failure(error))
            raise

        try:
            deadline.check('ready_webhook')
            self._webhook_client.send_ready(job, chunk_count)
            deadline.check('ready_webhook')
        except ControlledIndexingError as error:
            self._notify_controlled_error(job, error)
            raise
        except Exception as error:
            self._notify_error(job, self._describe_indexing_failure(error))
            raise

        logger.info(
            "Indexing complete for repo %s: %d chunks stored",
            job.repo_id,
            chunk_count,
        )

    def _run_with_deadline(
        self,
        deadline: IndexingDeadline,
        phase: str,
        operation: Callable[[], T],
        timeout_event: threading.Event,
    ) -> T:
        deadline.check(phase)
        result_queue: Queue[tuple[bool, T | BaseException]] = Queue(maxsize=1)

        def _target() -> None:
            try:
                result_queue.put((True, operation()))
            except BaseException as error:
                result_queue.put((False, error))

        worker = threading.Thread(
            target=_target,
            name=f'indexing-{phase}-{id(operation)}',
            daemon=True,
        )
        worker.start()

        try:
            timeout_seconds = deadline.remaining_seconds(phase)
            succeeded, result = result_queue.get(timeout=timeout_seconds)
        except Empty as exc:
            timeout_event.set()
            raise deadline.timeout_error(phase) from exc
        except ControlledIndexingError:
            timeout_event.set()
            raise

        if not succeeded:
            if isinstance(result, BaseException):
                raise result
            raise RuntimeError(f'Indexing phase {phase} failed without an exception')

        deadline.check(phase)
        return result

    def _send_cloning_started(self, job: IndexingJob) -> None:
        try:
            self._webhook_client.send_cloning_started(job)
        except Exception as error:
            self._notify_error(job, self._describe_indexing_failure(error))
            raise

    def _notify_error(self, job: IndexingJob, error_message: str) -> None:
        try:
            self._webhook_client.send_error(job, error_message)
        except Exception:
            logger.exception('Failed to send error webhook for job %s', job.job_id)

    def _notify_controlled_error(self, job: IndexingJob, error: ControlledIndexingError) -> None:
        logger.warning(
            'Blocking indexing job %s for repo %s: %s',
            job.job_id,
            job.repo_id,
            error.technical_details,
        )
        self._notify_error(job, error.user_message)

    def _describe_clone_failure(self, error: Exception) -> str:
        if isinstance(error, GitCommandError):
            stderr = (error.stderr or '').strip()
            if stderr:
                return f'Clone failed: {stderr.splitlines()[-1].strip()}'

        message = str(error).strip() or error.__class__.__name__
        return f'Clone failed: {message}'

    def _describe_indexing_failure(self, error: Exception) -> str:
        message = str(error).strip() or error.__class__.__name__
        return f'Indexing failed: {message}'

    def _describe_summary_failure(self, error: Exception) -> str:
        message = str(error).strip() or error.__class__.__name__
        return f'Summary generation failed: {message}'
    
    def _describe_chunking_failure(self, error: Exception) -> str:
        message = str(error).strip() or error.__class__.__name__
        return f"Chunking failed: {message}"

    def _describe_embedding_failure(self, error: Exception) -> str:
        message = str(error).strip() or error.__class__.__name__
        return f"Embedding failed: {message}"
