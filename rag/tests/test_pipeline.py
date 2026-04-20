from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.models import (
    ClonedRepository,
    IndexingJob,
    RepositorySummary,
    RepositorySummaryContext,
)
from codeindex_rag.indexing.pipeline import RepositoryIndexingPipeline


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

    def send_embedding_started(self, job: IndexingJob, summary: RepositorySummary) -> None:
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


class RecordingChunkingService:
    def __init__(self) -> None:
        self.calls: list[tuple[IndexingJob, ClonedRepository]] = []

    def build_chunks(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
    ) -> tuple[object, ...]:
        self.calls.append((job, repository))
        return ({'file_path': 'src/index.ts'},)


class FailingChunkingService:
    def build_chunks(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
    ) -> tuple[object, ...]:
        del job, repository
        raise RuntimeError('semantic splitter failed')


class RepositoryIndexingPipelineTests(unittest.TestCase):
    def test_run_sends_cloning_summarizing_and_embedding_with_summary(self) -> None:
        webhook_client = RecordingWebhookClient()
        git_provider = SuccessfulGitProvider()
        summary_generator = SuccessfulSummaryGenerator()
        chunking_service = RecordingChunkingService()
        pipeline = RepositoryIndexingPipeline(
            git_provider=git_provider,
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=summary_generator,
            chunking_service=chunking_service,
        )

        pipeline.run(self._build_job())

        self.assertEqual(len(git_provider.calls), 1)
        self.assertEqual(len(summary_generator.calls), 1)
        self.assertEqual(len(chunking_service.calls), 1)
        self.assertEqual(
            webhook_client.events,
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

        chunking_job, chunking_repository = chunking_service.calls[0]
        self.assertEqual(chunking_job.repo_id, 'repo-99')
        self.assertEqual(chunking_repository.commit_sha, 'abc123def456')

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

    def test_run_sends_error_webhook_when_chunking_fails(self) -> None:
        webhook_client = RecordingWebhookClient()
        pipeline = RepositoryIndexingPipeline(
            git_provider=SuccessfulGitProvider(),
            webhook_client=webhook_client,
            summary_context_builder=StaticSummaryContextBuilder(),
            summary_generator=SuccessfulSummaryGenerator(),
            chunking_service=FailingChunkingService(),
        )

        with self.assertRaisesRegex(RuntimeError, 'semantic splitter failed'):
            pipeline.run(self._build_job())

        self.assertEqual(
            webhook_client.events,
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
                (
                    'error',
                    {
                        'repo_id': 'repo-99',
                        'error_message': 'Chunking failed: semantic splitter failed',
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
