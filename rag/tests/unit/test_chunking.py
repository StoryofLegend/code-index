from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.chunking import RepositoryChunkingService
from codeindex_rag.indexing.models import ClonedRepository, IndexingJob

FIXTURES_ROOT = TESTS_ROOT / 'fixtures' / 'chunking'


class RepositoryChunkingServiceTests(unittest.TestCase):
    def test_build_chunks_sets_expected_metadata_for_python_and_readme(self) -> None:
        repository = self._build_repository('python_readme')

        chunks = RepositoryChunkingService().build_chunks(self._build_job(), repository)

        python_chunks = [chunk for chunk in chunks if chunk.file_path == 'src/auth.py']
        readme_chunks = [chunk for chunk in chunks if chunk.file_path == 'README.md']

        self.assertGreaterEqual(len(python_chunks), 1)
        self.assertGreaterEqual(len(readme_chunks), 1)

        python_chunk = python_chunks[0]
        self.assertEqual(python_chunk.repo_id, 'repo-42')
        self.assertEqual(python_chunk.language, 'python')
        self.assertEqual(python_chunk.chunk_type, 'function')
        self.assertEqual(python_chunk.start_line, 1)
        self.assertEqual(python_chunk.end_line, 2)
        self.assertEqual(
            python_chunk.to_metadata(),
            {
                'repo_id': 'repo-42',
                'file_path': 'src/auth.py',
                'language': 'python',
                'chunk_type': 'function',
                'start_line': 1,
                'end_line': 2,
            },
        )

        readme_chunk = readme_chunks[0]
        self.assertEqual(readme_chunk.repo_id, 'repo-42')
        self.assertEqual(readme_chunk.language, 'markdown')
        self.assertEqual(readme_chunk.chunk_type, 'readme')
        self.assertGreaterEqual(readme_chunk.start_line, 1)
        self.assertGreaterEqual(readme_chunk.end_line, readme_chunk.start_line)

    def test_build_chunks_handles_typescript_files_with_same_metadata_contract(self) -> None:
        repository = self._build_repository('typescript')

        chunks = RepositoryChunkingService().build_chunks(self._build_job(), repository)

        self.assertEqual(len(chunks), 1)

        chunk = chunks[0]
        self.assertEqual(chunk.repo_id, 'repo-42')
        self.assertEqual(chunk.file_path, 'src/index.ts')
        self.assertEqual(chunk.language, 'typescript')
        self.assertEqual(chunk.chunk_type, 'function')
        self.assertEqual(chunk.start_line, 1)
        self.assertEqual(chunk.end_line, 3)

    def _build_repository(self, fixture_name: str) -> ClonedRepository:
        repository_path = FIXTURES_ROOT / fixture_name
        indexable_files = tuple(
            sorted(
                (path for path in repository_path.rglob('*') if path.is_file()),
                key=lambda path: path.as_posix(),
            )
        )

        return ClonedRepository(
            job_id='job-42',
            workspace_path=repository_path.parent,
            repository_path=repository_path,
            commit_sha='abc123',
            indexable_files=indexable_files,
        )

    def _build_job(self) -> IndexingJob:
        return IndexingJob(
            job_id='job-42',
            repo_id='repo-42',
            git_url='https://github.com/openai/openai-python.git',
            webhook_url='https://app.example.com/api/internal/webhook',
            webhook_secret='test-secret',
        )
