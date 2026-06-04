from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import unittest
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))


@dataclass(slots=True)
class RecordedWebhookEvent:
    path: str
    secret: str | None
    payload: dict[str, object]


class _WebhookCaptureServer(ThreadingHTTPServer):
    def __init__(self, server_address: tuple[str, int], expected_secret: str) -> None:
        super().__init__(server_address, _WebhookCaptureHandler)
        self.expected_secret = expected_secret
        self.events: list[RecordedWebhookEvent] = []
        self.lock = threading.Lock()


class _WebhookCaptureHandler(BaseHTTPRequestHandler):
    server: _WebhookCaptureServer

    def do_POST(self) -> None:  # noqa: N802 - stdlib API
        content_length = int(self.headers.get('Content-Length', '0'))
        raw_body = self.rfile.read(content_length)

        try:
            payload = json.loads(raw_body.decode('utf-8'))
        except json.JSONDecodeError:
            self.send_response(400)
            self.end_headers()
            return

        event = RecordedWebhookEvent(
            path=self.path,
            secret=self.headers.get('X-Webhook-Secret'),
            payload=payload,
        )

        with self.server.lock:
            self.server.events.append(event)

        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(b'{"ok": true}')

    def log_message(self, format: str, *args: object) -> None:
        del format, args


class ShellbeatsLiveIntegrationTests(unittest.TestCase):
    def test_pipeline_runs_against_shellbeats_and_enters_placeholder_embedding_with_summary(self) -> None:
        if os.getenv('CODEINDEX_RUN_LIVE_INTEGRATION') != '1':
            self.skipTest(
                'Live integration disabled. Set CODEINDEX_RUN_LIVE_INTEGRATION=1 to enable.'
            )

        groq_api_key = os.getenv('GROQ_API_KEY')
        if not groq_api_key:
            self.skipTest('GROQ_API_KEY is required for the live integration test.')

        from codeindex_rag.indexing.git_provider import GitPythonProvider
        from codeindex_rag.indexing.models import IndexingJob
        from codeindex_rag.indexing.pipeline import RepositoryIndexingPipeline
        from codeindex_rag.indexing.summary_context import RepositorySummaryContextBuilder
        from codeindex_rag.indexing.summary_generation import LlamaIndexGroqSummaryGenerator
        from codeindex_rag.indexing.webhooks import HttpIndexingWebhookClient

        repo_url = os.getenv(
            'CODEINDEX_LIVE_REPO_URL',
            'https://github.com/espinielli/shellbeats',
        )
        expected_secret = 'live-shellbeats-secret'

        with tempfile.TemporaryDirectory(prefix='codeindex-live-shellbeats-') as temp_dir:
            workspace_root = Path(temp_dir) / 'workspace'
            server = _WebhookCaptureServer(('127.0.0.1', 0), expected_secret)
            server_thread = threading.Thread(target=server.serve_forever, daemon=True)
            server_thread.start()

            try:
                summary_generator = LlamaIndexGroqSummaryGenerator(api_key=groq_api_key)
                pipeline = RepositoryIndexingPipeline(
                    git_provider=GitPythonProvider(workspace_root=workspace_root),
                    webhook_client=HttpIndexingWebhookClient(timeout_seconds=30.0),
                    summary_context_builder=RepositorySummaryContextBuilder(),
                    summary_generator=summary_generator,
                )
                job = IndexingJob(
                    job_id='live-shellbeats',
                    repo_id='shellbeats-live',
                    git_url=repo_url,
                    webhook_url=f'http://127.0.0.1:{server.server_port}/api/internal/webhook',
                    webhook_secret=expected_secret,
                )

                pipeline.run(job)
            finally:
                server.shutdown()
                server.server_close()
                server_thread.join(timeout=5)

        self.assertEqual(
            [event.payload['status'] for event in server.events],
            ['cloning', 'summarizing', 'embedding'],
        )

        for event in server.events:
            self.assertEqual(event.path, '/api/internal/webhook')
            self.assertEqual(event.secret, expected_secret)

        summarizing_payload = server.events[1].payload
        embedding_payload = server.events[2].payload

        self.assertIsInstance(summarizing_payload.get('commit_id'), str)
        self.assertTrue(str(summarizing_payload['commit_id']).strip())

        summary = embedding_payload.get('summary')
        self.assertIsInstance(summary, dict)
        assert isinstance(summary, dict)
        self.assertEqual(embedding_payload.get('progress'), 0)
        self.assertIsNone(embedding_payload.get('commit_id'))

        for field_name in (
            'description',
            'languages',
            'entryPoints',
            'keyDependencies',
            'architecture',
            'folderStructure',
        ):
            self.assertIn(field_name, summary)

        self.assertTrue(str(summary['description']).strip())
        self.assertTrue(str(summary['architecture']).strip())
        self.assertTrue(str(summary['folderStructure']).strip())
        self.assertIsInstance(summary['languages'], list)
        self.assertIsInstance(summary['entryPoints'], list)
        self.assertIsInstance(summary['keyDependencies'], list)
