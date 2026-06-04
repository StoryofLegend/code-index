from __future__ import annotations

import json
import shutil
import sys
import threading
import unittest
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import chromadb
from chromadb.api.client import SharedSystemClient
from chromadb.api.types import Documents, Embeddings
from git import Actor, Repo

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'
TEST_ARTIFACTS_DIR = TESTS_ROOT / '.tmp'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.chunking import RepositoryChunkingService
from codeindex_rag.indexing.embedding import ChromaEmbeddingService, _collection_name
from codeindex_rag.indexing.git_provider import GitPythonProvider
from codeindex_rag.indexing.models import (
    ClonedRepository,
    IndexingJob,
    RepositorySummary,
    RepositorySummaryContext,
)
from codeindex_rag.indexing.pipeline import RepositoryIndexingPipeline
from codeindex_rag.indexing.security import IndexingLimitExceeded, IndexingLimits
from codeindex_rag.indexing.summary_context import RepositorySummaryContextBuilder
from codeindex_rag.indexing.webhooks import HttpIndexingWebhookClient


@dataclass(frozen=True, slots=True)
class RecordedWebhookEvent:
    path: str
    secret: str | None
    payload: dict[str, object]


class _WebhookCaptureServer(ThreadingHTTPServer):
    def __init__(self, server_address: tuple[str, int]) -> None:
        super().__init__(server_address, _WebhookCaptureHandler)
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


class DeterministicChromaEmbeddingFunction:
    def __call__(self, input: Documents) -> Embeddings:
        vectors: Embeddings = []
        for document in input:
            text = str(document)
            vectors.append(
                [
                    float(len(text) % 11),
                    float(sum(ord(char) for char in text[:32]) % 17),
                    1.0,
                ]
            )
        return vectors

    def name(self) -> str:
        return 'codeindex-test-embedding'

    def is_legacy(self) -> bool:
        return True


class FailingChromaEmbeddingFunction:
    def __call__(self, input: Documents) -> Embeddings:
        del input
        raise RuntimeError('embedding backend unavailable')

    def name(self) -> str:
        return 'codeindex-failing-test-embedding'

    def is_legacy(self) -> bool:
        return True


class ContextAwareSummaryGenerator:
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
            description='Repository locale usata per testare la pipeline RAG.',
            languages=list(context.detected_languages),
            entryPoints=[
                excerpt.relative_path.as_posix()
                for excerpt in context.entry_point_excerpts
            ],
            keyDependencies=list(context.dependency_candidates),
            architecture='Applicazione di esempio con entry point TypeScript e modulo Python.',
            folderStructure=context.directory_tree or 'Non determinabile',
        )


class CopyingLocalGitProvider(GitPythonProvider):
    def __init__(self, source_repository_path: Path, workspace_root: Path) -> None:
        super().__init__(workspace_root=workspace_root)
        self._source_repository_path = source_repository_path

    def _clone_repository(self, git_url: str, repository_path: Path) -> None:
        del git_url
        shutil.copytree(self._source_repository_path, repository_path)


class RepositoryIndexingPipelineIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_root = TEST_ARTIFACTS_DIR / self._testMethodName
        shutil.rmtree(self.temp_root, ignore_errors=True)
        self.temp_root.mkdir(parents=True)

        self.source_repository_path = self.temp_root / 'source-repo'
        self.workspace_root = self.temp_root / 'workspaces'
        self.chroma_path = self.temp_root / 'chroma'
        self.embedding_function = DeterministicChromaEmbeddingFunction()
        self.chroma_client = chromadb.PersistentClient(path=str(self.chroma_path))

        self.server = _WebhookCaptureServer(('127.0.0.1', 0))
        self.server_thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.server_thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.server_thread.join(timeout=5)
        del self.chroma_client
        SharedSystemClient.clear_system_cache()
        shutil.rmtree(self.temp_root, ignore_errors=True)

    def test_run_indexes_local_repository_and_persists_chunks_in_chroma(self) -> None:
        self._build_source_repository(
            {
                'README.md': '# Demo repository\nA small service used by integration tests.\n',
                'package.json': json.dumps(
                    {
                        'name': 'codeindex-demo',
                        'main': 'src/index.ts',
                        'dependencies': {'fastify': '^5.0.0'},
                    },
                    indent=2,
                ),
                'src/index.ts': 'export function bootstrap() {\n  return "ready"\n}\n',
                'src/auth.py': 'def authenticate(token: str) -> bool:\n    return token == "secret"\n',
                'dist/bundle.js': 'console.log("should not be indexed")\n',
                'node_modules/lib/index.js': 'module.exports = {}\n',
            }
        )
        summary_generator = ContextAwareSummaryGenerator()
        job = self._build_job(repo_id='repo-integration-success')

        self._build_pipeline(summary_generator=summary_generator).run(job)

        payloads = self._recorded_payloads()
        statuses = [payload['status'] for payload in payloads]
        self.assertEqual(statuses[0], 'cloning')
        self.assertEqual(statuses[1], 'summarizing')
        self.assertIn('embedding', statuses)
        self.assertEqual(statuses[-1], 'ready')
        self.assertTrue(all(payload.get('index_run_id') == 'run-integration-1' for payload in payloads))
        self.assertTrue(all(event.secret == 'integration-secret' for event in self.server.events))
        self.assertTrue(all(event.path == '/api/internal/webhook' for event in self.server.events))

        embedding_payload = next(
            payload
            for payload in payloads
            if payload['status'] == 'embedding' and 'summary' in payload
        )
        summary = embedding_payload['summary']
        self.assertIsInstance(summary, dict)
        assert isinstance(summary, dict)
        self.assertIn('TypeScript', summary['languages'])
        self.assertIn('Python', summary['languages'])
        self.assertIn('fastify', summary['keyDependencies'])
        self.assertIn('src/index.ts', summary['entryPoints'])

        self.assertEqual(len(summary_generator.calls), 1)
        _called_job, cloned_repository, context = summary_generator.calls[0]
        indexed_paths = {
            path.relative_to(cloned_repository.repository_path).as_posix()
            for path in cloned_repository.indexable_files
        }
        self.assertIn('src/index.ts', indexed_paths)
        self.assertIn('src/auth.py', indexed_paths)
        self.assertNotIn('dist/bundle.js', indexed_paths)
        self.assertNotIn('node_modules/lib/index.js', indexed_paths)
        self.assertIn('src/index.ts', context.render_entry_point_excerpts())

        collection = self.chroma_client.get_collection(
            name=_collection_name(job.repo_id),
            embedding_function=self.embedding_function,
        )
        stored = collection.get(include=['documents', 'metadatas'])
        self.assertEqual(collection.count(), payloads[-1]['chunk_count'])
        self.assertGreater(collection.count(), 0)

        metadatas = stored['metadatas'] or []
        stored_paths = {metadata['file_path'] for metadata in metadatas}
        self.assertIn('src/index.ts', stored_paths)
        self.assertIn('src/auth.py', stored_paths)
        self.assertTrue(all(metadata['repo_id'] == job.repo_id for metadata in metadatas))
        self.assertTrue(all(int(metadata['start_line']) >= 1 for metadata in metadatas))
        self.assertTrue(all(int(metadata['end_line']) >= int(metadata['start_line']) for metadata in metadatas))

    def test_run_sends_error_and_does_not_promote_collection_when_embedding_fails(self) -> None:
        self._build_source_repository(
            {
                'README.md': '# Demo repository\n',
                'src/index.ts': 'export function bootstrap() {\n  return "ready"\n}\n',
            }
        )
        job = self._build_job(repo_id='repo-integration-embedding-error')

        with self.assertRaisesRegex(RuntimeError, 'embedding backend unavailable'):
            self._build_pipeline(
                embedding_function=FailingChromaEmbeddingFunction(),
            ).run(job)

        payloads = self._recorded_payloads()
        self.assertEqual(payloads[-1]['status'], 'error')
        self.assertIn('Embedding failed: embedding backend unavailable', payloads[-1]['error_message'])
        self.assertNotIn(_collection_name(job.repo_id), self._collection_names())
        self.assertFalse(any(name.startswith('tmp-') for name in self._collection_names()))

    def test_run_blocks_repository_when_integration_limit_is_exceeded(self) -> None:
        self._build_source_repository(
            {
                'README.md': '# Oversized repository\n',
                'src/large.py': 'x = "' + ('a' * 256) + '"\n',
            }
        )
        job = self._build_job(repo_id='repo-integration-too-large')

        with self.assertRaises(IndexingLimitExceeded):
            self._build_pipeline(
                limits=IndexingLimits(max_indexable_bytes=64),
            ).run(job)

        payloads = self._recorded_payloads()
        self.assertEqual([payload['status'] for payload in payloads], ['cloning', 'error'])
        self.assertEqual(
            payloads[-1]['error_message'],
            'Repository troppo grande: i file indicizzabili superano il limite configurato.',
        )
        self.assertNotIn(_collection_name(job.repo_id), self._collection_names())

    def _build_pipeline(
        self,
        summary_generator: ContextAwareSummaryGenerator | None = None,
        embedding_function: object | None = None,
        limits: IndexingLimits | None = None,
    ) -> RepositoryIndexingPipeline:
        return RepositoryIndexingPipeline(
            git_provider=CopyingLocalGitProvider(
                source_repository_path=self.source_repository_path,
                workspace_root=self.workspace_root,
            ),
            webhook_client=HttpIndexingWebhookClient(timeout_seconds=5.0),
            summary_context_builder=RepositorySummaryContextBuilder(),
            summary_generator=summary_generator or ContextAwareSummaryGenerator(),
            chunking_service=RepositoryChunkingService(),
            embedding_service=ChromaEmbeddingService(
                chroma_client=self.chroma_client,
                embedding_function=embedding_function or self.embedding_function,
                batch_size=2,
            ),
            limits=limits or IndexingLimits(timeout_seconds=30.0),
        )

    def _build_job(self, repo_id: str) -> IndexingJob:
        return IndexingJob(
            job_id=f'{repo_id}-job',
            repo_id=repo_id,
            git_url=self.source_repository_path.resolve().as_uri(),
            webhook_url=f'http://127.0.0.1:{self.server.server_port}/api/internal/webhook',
            webhook_secret='integration-secret',
            index_run_id='run-integration-1',
        )

    def _build_source_repository(self, files: dict[str, str]) -> str:
        author = Actor('CodeIndex Integration Test', 'integration@example.com')
        self.source_repository_path.mkdir(parents=True, exist_ok=True)
        repository = Repo.init(str(self.source_repository_path))

        for relative_path, content in files.items():
            file_path = self.source_repository_path / relative_path
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(content, encoding='utf-8')

        repository.index.add(sorted(files))
        return repository.index.commit(
            'Initial integration fixture',
            author=author,
            committer=author,
        ).hexsha

    def _recorded_payloads(self) -> list[dict[str, object]]:
        with self.server.lock:
            return [dict(event.payload) for event in self.server.events]

    def _collection_names(self) -> list[str]:
        names: list[str] = []
        for collection in self.chroma_client.list_collections():
            if isinstance(collection, str):
                names.append(collection)
            else:
                names.append(collection.name)
        return names
