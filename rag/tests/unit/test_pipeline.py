from __future__ import annotations

import sys
import shutil
import time
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'
TEST_ARTIFACTS_DIR = TESTS_ROOT / '.tmp'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.models import (
    ClonedRepository,
    IndexingJob,
    RepositorySummary,
    RepositorySummaryContext,
)
from codeindex_rag.indexing.pipeline import RepositoryIndexingPipeline
from codeindex_rag.indexing.security import (
    IndexingLimitExceeded,
    IndexingLimits,
    IndexingTimeoutExceeded,
)


class RecordingWebhookClient:
    def __init__(self) -> None:
        self.events: list[tuple[str, dict[str, object]]] = []

    def send_cloning_started(self, job: IndexingJob) -> None:
        self.events.append(('cloning', {'repo_id': job.repo_id}))

    def send_summarizing_started(self, job: IndexingJob, commit_sha: str) -> None:
        self.events.append(
            (
                'summarizing',
                {
                    'repo_id': job.repo_id,
                    'commit_id': commit_sha,
                },
            )
        )

    def send_embedding_started(
        self,
        job: IndexingJob,
        summary: RepositorySummary,
    ) -> None:
        self.events.append(
            (
                'embedding',
                {
                    'repo_id': job.repo_id,
                    'summary': summary.to_webhook_payload(),
                },
            )
        )

    def send_error(self, job: IndexingJob, error_message: str) -> None:
        self.events.append(
            (
                'error',
                {
                    'repo_id': job.repo_id,
                    'error_message': error_message,
                },
            )
        )

    def send_embedding_progress(self, job: IndexingJob, progress: int) -> None: 
        self.events.append(('embedding_progress', {'repo_id': job.repo_id, 'progress': progress}))

    def send_ready(self, job: IndexingJob, chunk_count: int) -> None:  
        self.events.append(('ready', {'repo_id': job.repo_id, 'chunk_count': chunk_count}))




class SuccessfulGitProvider:
    def __init__(self) -> None:
        self.calls: list[IndexingJob] = []

    def clone(self, job: IndexingJob) -> ClonedRepository:
        self.calls.append(job)
        repository_path = Path('/tmp/workspace/repo')
        return ClonedRepository(
            job_id=job.job_id,
            workspace_path=Path('/tmp/workspace'),
            repository_path=repository_path,
            commit_sha='abc123def456',
            indexable_files=(repository_path / 'src' / 'index.ts',),
        )


class FailingGitProvider:
    def clone(self, job: IndexingJob) -> ClonedRepository:
        raise RuntimeError('repository too large')


class StaticSummaryContextBuilder:
    def build(self, repository: ClonedRepository) -> RepositorySummaryContext:
        return RepositorySummaryContext(
            readme_excerpt='README',
            manifest_excerpts=(),
            entry_point_excerpts=(),
            directory_tree='src/\n  index.ts',
            detected_languages=('TypeScript',),
            dependency_candidates=('next',),
        )


class SuccessfulSummaryGenerator:
    def __init__(self) -> None:
        self.calls: list[tuple[IndexingJob, ClonedRepository, RepositorySummaryContext]] = []

    def generate(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
        context: RepositorySummaryContext,
    ) -> RepositorySummary:
        self.calls.append((job, repository, context))
        return RepositorySummary(
            description='Repository di test',
            languages=['TypeScript'],
            entryPoints=['src/index.ts'],
            keyDependencies=['next'],
            architecture='Architettura modulare',
            folderStructure='src/ contiene il codice applicativo',
        )


class FailingSummaryGenerator:
    def generate(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
        context: RepositorySummaryContext,
    ) -> RepositorySummary:
        raise RuntimeError('groq timeout')


class SlowSummaryGenerator(SuccessfulSummaryGenerator):
    def __init__(self, sleep_seconds: float) -> None:
        super().__init__()
        self._sleep_seconds = sleep_seconds

    def generate(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
        context: RepositorySummaryContext,
    ) -> RepositorySummary:
        time.sleep(self._sleep_seconds)
        return super().generate(job, repository, context)


class RepositoryIndexingPipelineTests(unittest.TestCase):
    def test_run_sends_cloning_summarizing_and_placeholder_embedding_with_summary(self) -> None:
        webhook_client = RecordingWebhookClient()
        git_provider = SuccessfulGitProvider()
        summary_generator = SuccessfulSummaryGenerator()
        pipeline = RepositoryIndexingPipeline(
            git_provider=git_provider,
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=summary_generator,
            chunking_service=SuccessfulChunkingService(),
            embedding_service=SuccessfulEmbeddingService(),
        )

        pipeline.run(self._build_job())

        self.assertEqual(len(git_provider.calls), 1)
        self.assertEqual(len(summary_generator.calls), 1)

        self.assertEqual(
            webhook_client.events[:3],
            [
                ('cloning', {'repo_id': 'repo-99'}),
                ('summarizing', {'repo_id': 'repo-99', 'commit_id': 'abc123def456'}),
                (
                    'embedding',
                    {
                        'repo_id': 'repo-99',
                        'summary': {
                            'description': 'Repository di test',
                            'languages': ['TypeScript'],
                            'entryPoints': ['src/index.ts'],
                            'keyDependencies': ['next'],
                            'architecture': 'Architettura modulare',
                            'folderStructure': 'src/ contiene il codice applicativo',
                        },
                    },
                ),
            ],
        )


    def test_run_sends_error_webhook_when_clone_fails(self) -> None:
        webhook_client = RecordingWebhookClient()
        pipeline = RepositoryIndexingPipeline(
            git_provider=FailingGitProvider(),
            webhook_client=webhook_client,
        )

        with self.assertRaisesRegex(RuntimeError, 'repository too large'):
            pipeline.run(self._build_job())

        self.assertEqual(
            webhook_client.events,
            [
                ('cloning', {'repo_id': 'repo-99'}),
                ('error', {'repo_id': 'repo-99', 'error_message': 'Clone failed: repository too large'}),
            ],
        )

    def test_run_sends_error_webhook_when_summary_generation_fails(self) -> None:
        webhook_client = RecordingWebhookClient()
        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=FailingSummaryGenerator(),
        )

        with self.assertRaisesRegex(RuntimeError, 'groq timeout'):
            pipeline.run(self._build_job())

        self.assertEqual(
            webhook_client.events,
            [
                ('cloning', {'repo_id': 'repo-99'}),
                ('summarizing', {'repo_id': 'repo-99', 'commit_id': 'abc123def456'}),
                (
                    'error',
                    {
                        'repo_id': 'repo-99',
                        'error_message': 'Summary generation failed: groq timeout',
                    },
                ),
            ],
        )

    def _build_job(self) -> IndexingJob:
        return IndexingJob(
            job_id='job-99',
            repo_id='repo-99',
            git_url='https://github.com/openai/openai-python.git',
            webhook_url='https://app.example.com/api/internal/webhook',
            webhook_secret='test-secret',
        )

class SuccessfulChunkingService:
    def build_chunks(self, job, repository):
        from codeindex_rag.indexing.chunking import RepositoryChunk
        return (
            RepositoryChunk(
                text="def foo(): pass",
                repo_id=job.repo_id,
                file_path="src/foo.py",
                language="python",
                chunk_type="function",
                start_line=1,
                end_line=1,
            ),
        )


class SuccessfulEmbeddingService:
    def __init__(self) -> None:
        self.calls: list[tuple] = []

    def embed_and_store(self, repo_id, chunks, progress_callback=None):
        self.calls.append((repo_id, chunks))
        if progress_callback:
            progress_callback(50)
            progress_callback(100)
        return len(chunks)


class FailingEmbeddingService:
    def embed_and_store(self, repo_id, chunks, progress_callback=None):
        raise RuntimeError("chroma unavailable")


class StaticClonedRepositoryProvider:
    def __init__(self, repository: ClonedRepository) -> None:
        self._repository = repository

    def clone(self, job: IndexingJob) -> ClonedRepository:
        return self._repository


class SlowChunkingService:
    def __init__(self, sleep_seconds: float = 0.2) -> None:
        self._sleep_seconds = sleep_seconds

    def build_chunks(self, job, repository):
        time.sleep(self._sleep_seconds)
        return ()


class FullPipelineTests(unittest.TestCase):
    """Testa il flusso completo cloning→summary→chunking→embedding→ready."""

    def test_run_sends_full_event_sequence_on_success(self) -> None:
        webhook_client = RecordingWebhookClient()
        embedding_service = SuccessfulEmbeddingService()

        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=SuccessfulSummaryGenerator(),
            chunking_service=SuccessfulChunkingService(),
            embedding_service=embedding_service,
        )
        pipeline.run(self._build_job())

        event_names = [e[0] for e in webhook_client.events]
        self.assertEqual(
            event_names,
            ["cloning", "summarizing", "embedding", "embedding_progress", "embedding_progress", "ready"],
        )
        ready_event = webhook_client.events[-1]
        self.assertEqual(ready_event[1]["chunk_count"], 1)

    def test_run_sends_error_when_embedding_fails(self) -> None:
        webhook_client = RecordingWebhookClient()

        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=SuccessfulSummaryGenerator(),
            chunking_service=SuccessfulChunkingService(),
            embedding_service=FailingEmbeddingService(),
        )

        with self.assertRaisesRegex(RuntimeError, "chroma unavailable"):
            pipeline.run(self._build_job())

        last_event = webhook_client.events[-1]
        self.assertEqual(last_event[0], "error")
        self.assertIn("Embedding failed", last_event[1]["error_message"])

    def test_run_blocks_repository_when_indexable_bytes_limit_is_exceeded(self) -> None:
        webhook_client = RecordingWebhookClient()

        temp_root = TEST_ARTIFACTS_DIR / "pipeline-security-test"
        shutil.rmtree(temp_root, ignore_errors=True)
        temp_root.mkdir(parents=True, exist_ok=True)

        try:
            repository_path = temp_root / "repo"
            source_path = repository_path / "src" / "large.py"
            source_path.parent.mkdir(parents=True)
            source_path.write_text("x" * 16, encoding="utf-8")
            cloned_repository = ClonedRepository(
                job_id="job-99",
                workspace_path=temp_root,
                repository_path=repository_path,
                commit_sha="abc123def456",
                indexable_files=(source_path,),
            )
            pipeline = RepositoryIndexingPipeline(
                git_provider=StaticClonedRepositoryProvider(cloned_repository),
                webhook_client=webhook_client,
                limits=IndexingLimits(max_indexable_bytes=8),
            )

            with self.assertRaises(IndexingLimitExceeded):
                pipeline.run(self._build_job())
        finally:
            shutil.rmtree(temp_root, ignore_errors=True)

        self.assertEqual(webhook_client.events[0][0], "cloning")
        self.assertEqual(webhook_client.events[-1][0], "error")
        self.assertEqual(
            webhook_client.events[-1][1]["error_message"],
            "Repository troppo grande: i file indicizzabili superano il limite configurato.",
        )

    def test_run_sends_controlled_error_when_timeout_is_exceeded(self) -> None:
        webhook_client = RecordingWebhookClient()

        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=SuccessfulSummaryGenerator(),
            chunking_service=SlowChunkingService(),
            limits=IndexingLimits(timeout_seconds=0.05),
        )

        with self.assertRaises(IndexingTimeoutExceeded):
            pipeline.run(self._build_job())

        self.assertEqual(webhook_client.events[-1][0], "error")
        self.assertEqual(
            webhook_client.events[-1][1]["error_message"],
            "Timeout raggiunto. Il repository è troppo grande per essere elaborato.",
        )
        self.assertNotIn("ready", [event[0] for event in webhook_client.events])

    def test_run_interrupts_blocking_summary_generation_when_deadline_expires(self) -> None:
        webhook_client = RecordingWebhookClient()

        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=SlowSummaryGenerator(sleep_seconds=0.5),
            limits=IndexingLimits(timeout_seconds=0.05),
        )

        started_at = time.monotonic()
        with self.assertRaises(IndexingTimeoutExceeded):
            pipeline.run(self._build_job())
        elapsed_seconds = time.monotonic() - started_at

        self.assertLess(elapsed_seconds, 0.3)
        self.assertEqual(webhook_client.events[-1][0], "error")
        self.assertEqual(
            webhook_client.events[-1][1]["error_message"],
            "Timeout raggiunto. Il repository è troppo grande per essere elaborato.",
        )
        self.assertNotIn("embedding", [event[0] for event in webhook_client.events])

    def _build_job(self):
        return IndexingJob(
            job_id="job-99",
            repo_id="repo-99",
            git_url="https://github.com/openai/openai-python.git",
            webhook_url="https://app.example.com/api/internal/webhook",
            webhook_secret="test-secret",
        )
