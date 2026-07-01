from __future__ import annotations

import sys
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

from git import Actor, Repo

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'
TEST_ARTIFACTS_DIR = TESTS_ROOT / '.tmp'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.git_provider import GitPythonProvider
from codeindex_rag.indexing.models import IndexingJob


class GitPythonProviderTests(unittest.TestCase):
    def test_clone_uses_shallow_depth(self) -> None:
        provider = GitPythonProvider(workspace_root=Path.cwd())
        target_path = Path('C:/tmp/codeindex-rag/repo')

        with patch('codeindex_rag.indexing.git_provider.Repo.clone_from') as clone_from:
            provider._clone_repository('https://github.com/openai/openai-python.git', target_path)

        clone_from.assert_called_once_with(
            'https://github.com/openai/openai-python.git',
            str(target_path),
            depth=1,
        )

    def test_clone_filters_blacklisted_paths_and_returns_head_commit(self) -> None:
        TEST_ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        temp_root = TEST_ARTIFACTS_DIR / 'git-provider-test'

        if temp_root.exists():
            shutil.rmtree(temp_root)

        temp_root.mkdir(parents=True, exist_ok=True)

        try:
            source_repository_path = temp_root / 'source-repo'
            workspace_root = temp_root / 'workspaces'

            head_commit = self._build_source_repository(source_repository_path)
            provider = GitPythonProvider(workspace_root=workspace_root)

            job = IndexingJob(
                job_id='job-42',
                repo_id='repo-42',
                git_url=source_repository_path.resolve().as_uri(),
                webhook_url='https://app.example.com/api/internal/webhook',
                webhook_secret='test-secret',
            )

            with patch.object(
                provider,
                '_clone_repository',
                side_effect=lambda _git_url, destination: shutil.copytree(
                    source_repository_path,
                    destination,
                ),
            ):
                cloned_repository = provider.clone(job)

            self.assertEqual(cloned_repository.commit_sha, head_commit)
            self.assertEqual(cloned_repository.workspace_path, workspace_root / 'job-42')
            self.assertTrue(cloned_repository.repository_path.exists())

            relative_paths = [
                path.relative_to(cloned_repository.repository_path).as_posix()
                for path in cloned_repository.indexable_files
            ]
            self.assertEqual(
                relative_paths,
                [
                    '.gitignore',
                    'Dockerfile',
                    'README.md',
                    'scripts/build.sh',
                    'src/main.py',
                    'src/nested/component.tsx',
                ],
            )
        finally:
            shutil.rmtree(temp_root, ignore_errors=True)

    def _build_source_repository(self, repository_path: Path) -> str:
        author = Actor('CodeIndex Test', 'test@example.com')
        repository_path.mkdir(parents=True, exist_ok=True)
        repository = Repo.init(str(repository_path))

        tracked_files = {
            'README.md': '# Demo repository\n',
            'Dockerfile': 'FROM python:3.12-slim\n',
            '.gitignore': 'node_modules/\n',
            'src/main.py': 'print("hello")\n',
            'src/nested/component.tsx': 'export const Example = () => null\n',
            'scripts/build.sh': '#!/usr/bin/env bash\necho build\n',
            'assets/logo.png': 'binary-content\n',
            'dist/bundle.js': 'console.log("skip dist")\n',
            'node_modules/react/index.js': 'module.exports = {}\n',
            '__pycache__/main.cpython-312.pyc': 'cache\n',
        }

        for relative_path, content in tracked_files.items():
            file_path = repository_path / relative_path
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(content, encoding='utf-8')

        repository.index.add(sorted(tracked_files))
        repository.index.commit('Initial commit', author=author, committer=author)

        main_file = repository_path / 'src' / 'main.py'
        main_file.write_text('print("hello world")\n', encoding='utf-8')
        repository.index.add(['src/main.py'])

        return repository.index.commit(
            'Second commit',
            author=author,
            committer=author,
        ).hexsha
