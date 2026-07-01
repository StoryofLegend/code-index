from __future__ import annotations

import json
import shutil
import sys
import unittest
from pathlib import Path

from git import Actor, Repo

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'
TEST_ARTIFACTS_DIR = TESTS_ROOT / '.tmp'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.models import ClonedRepository
from codeindex_rag.indexing.summary_context import RepositorySummaryContextBuilder


class RepositorySummaryContextBuilderTests(unittest.TestCase):
    def test_build_reads_key_files_and_extracts_context(self) -> None:
        TEST_ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        temp_root = TEST_ARTIFACTS_DIR / 'summary-context-test'

        if temp_root.exists():
            shutil.rmtree(temp_root)

        temp_root.mkdir(parents=True, exist_ok=True)

        try:
            repository_path = temp_root / 'repo'
            commit_sha = self._build_repository(repository_path)
            cloned_repository = ClonedRepository(
                job_id='job-summary',
                workspace_path=temp_root,
                repository_path=repository_path,
                commit_sha=commit_sha,
                indexable_files=tuple(sorted(repository_path.rglob('*.*'))),
            )

            context = RepositorySummaryContextBuilder().build(cloned_repository)

            self.assertIn('CodeIndex demo repository', context.readme_excerpt)
            self.assertIn('FILE: package.json', context.render_manifest_excerpts())
            self.assertIn('FILE: src/index.ts', context.render_entry_point_excerpts())
            self.assertIn('src/', context.directory_tree)
            self.assertEqual(context.detected_languages, ('TypeScript',))
            self.assertIn('next', context.dependency_candidates)
            self.assertIn('react', context.dependency_candidates)
        finally:
            shutil.rmtree(temp_root, ignore_errors=True)

    def _build_repository(self, repository_path: Path) -> str:
        author = Actor('CodeIndex Test', 'test@example.com')
        repository_path.mkdir(parents=True, exist_ok=True)
        repository = Repo.init(str(repository_path))

        files = {
            'README.md': '# CodeIndex demo repository\nThis project analyzes code repositories.\n',
            'package.json': json.dumps(
                {
                    'name': 'codeindex-demo',
                    'main': 'src/index.ts',
                    'dependencies': {'next': '^15.0.0', 'react': '^19.0.0'},
                    'devDependencies': {'typescript': '^5.0.0'},
                },
                indent=2,
            ),
            'src/index.ts': 'export function bootstrap() { return "ready" }\n',
            'src/app.ts': 'export const app = {}\n',
            'docs/notes.md': 'Some notes\n',
        }

        for relative_path, content in files.items():
            file_path = repository_path / relative_path
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(content, encoding='utf-8')

        repository.index.add(sorted(files))
        return repository.index.commit('Initial commit', author=author, committer=author).hexsha
