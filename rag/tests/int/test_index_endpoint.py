from __future__ import annotations

import unittest
from pathlib import Path
import sys

from fastapi import BackgroundTasks
from fastapi.testclient import TestClient

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.app import create_app
from codeindex_rag.api.routes.indexing import get_indexing_dispatcher
from codeindex_rag.indexing.git_urls import is_valid_git_repository_url, parse_git_repository_url
from codeindex_rag.indexing.models import IndexingJob


class RecordingDispatcher:
    def __init__(self) -> None:
        self.dispatched_jobs: list[IndexingJob] = []
        self.executed_job_ids: list[str] = []

    def dispatch(self, background_tasks: BackgroundTasks, job: IndexingJob) -> None:
        self.dispatched_jobs.append(job)
        background_tasks.add_task(self._record_execution, job.job_id)

    def _record_execution(self, job_id: str) -> None:
        self.executed_job_ids.append(job_id)


class IndexEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.dispatcher = RecordingDispatcher()
        self.app = create_app()
        self.app.dependency_overrides[get_indexing_dispatcher] = lambda: self.dispatcher
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()

    def test_returns_202_and_dispatches_background_job(self) -> None:
        response = self.client.post(
            '/index',
            json={
                'repo_id': 123,
                'git_url': 'https://github.com/openai/openai-python.git',
                'webhook_url': 'https://app.example.com/api/internal/webhook',
                'webhook_secret': 'super-secret',
            },
        )

        self.assertEqual(response.status_code, 202)

        body = response.json()
        self.assertIn('job_id', body)
        self.assertEqual(len(self.dispatcher.dispatched_jobs), 1)

        dispatched_job = self.dispatcher.dispatched_jobs[0]
        self.assertEqual(dispatched_job.job_id, body['job_id'])
        self.assertEqual(dispatched_job.repo_id, '123')
        self.assertEqual(dispatched_job.git_url, 'https://github.com/openai/openai-python.git')
        self.assertEqual(
            dispatched_job.webhook_url,
            'https://app.example.com/api/internal/webhook',
        )
        self.assertEqual(dispatched_job.webhook_secret, 'super-secret')
        self.assertIsNone(dispatched_job.index_run_id)
        self.assertEqual(self.dispatcher.executed_job_ids, [body['job_id']])

    def test_passes_index_run_id_when_provided(self) -> None:
        response = self.client.post(
            '/index',
            json={
                'repo_id': 123,
                'git_url': 'https://github.com/openai/openai-python.git',
                'webhook_url': 'https://app.example.com/api/internal/webhook',
                'webhook_secret': 'super-secret',
                'index_run_id': 'run-uuid-1',
            },
        )

        self.assertEqual(response.status_code, 202)
        dispatched_job = self.dispatcher.dispatched_jobs[-1]
        self.assertEqual(dispatched_job.index_run_id, 'run-uuid-1')

    def test_returns_422_when_git_url_is_not_a_supported_git_repository(self) -> None:
        response = self.client.post(
            '/index',
            json={
                'repo_id': 'repo-42',
                'git_url': 'https://example.com/archive.zip',
                'webhook_url': 'https://app.example.com/api/internal/webhook',
                'webhook_secret': 'super-secret',
            },
        )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json(), {'error': 'invalid_git_url'})
        self.assertEqual(self.dispatcher.dispatched_jobs, [])


class GitUrlValidationTests(unittest.TestCase):
    def test_accepts_github_and_gitlab_repository_urls(self) -> None:
        self.assertTrue(is_valid_git_repository_url('https://github.com/microsoft/TypeScript.git'))
        self.assertTrue(is_valid_git_repository_url('https://gitlab.com/gitlab-org/gitlab'))

    def test_parse_extracts_provider_owner_and_repository_name(self) -> None:
        parsed = parse_git_repository_url('https://github.com/openai/openai-python.git')

        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed.provider, 'github')
        self.assertEqual(parsed.owner, 'openai')
        self.assertEqual(parsed.name, 'openai-python')

    def test_rejects_unsupported_protocol_or_host(self) -> None:
        self.assertFalse(is_valid_git_repository_url('ftp://github.com/openai/openai-python.git'))
        self.assertFalse(is_valid_git_repository_url('https://example.com/openai/openai-python.git'))
