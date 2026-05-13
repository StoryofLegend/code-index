from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Final, Protocol

from git import Repo

from codeindex_rag.indexing.models import ClonedRepository, IndexingJob

DEFAULT_ALLOWED_EXTENSIONS: Final[frozenset[str]] = frozenset(
    {
        '.bash',
        '.c',
        '.cc',
        '.cfg',
        '.cjs',
        '.cpp',
        '.cs',
        '.css',
        '.cts',
        '.cxx',
        '.go',
        '.h',
        '.hh',
        '.hpp',
        '.html',
        '.ini',
        '.java',
        '.js',
        '.json',
        '.jsx',
        '.kt',
        '.kts',
        '.less',
        '.lua',
        '.m',
        '.md',
        '.mdx',
        '.mm',
        '.mjs',
        '.mts',
        '.php',
        '.ps1',
        '.py',
        '.rb',
        '.rs',
        '.sass',
        '.scala',
        '.scss',
        '.sh',
        '.sql',
        '.swift',
        '.toml',
        '.ts',
        '.tsx',
        '.txt',
        '.xml',
        '.yaml',
        '.yml',
        '.zsh',
    }
)
DEFAULT_ALLOWED_FILENAMES: Final[frozenset[str]] = frozenset(
    {
        '.dockerignore',
        '.editorconfig',
        '.env.example',
        '.env.sample',
        '.gitignore',
        'dockerfile',
        'gemfile',
        'makefile',
        'podfile',
        'procfile',
        'rakefile',
        'readme',
    }
)
DEFAULT_BLOCKED_DIRECTORIES: Final[frozenset[str]] = frozenset(
    {
        '.cache',
        '.git',
        '.hg',
        '.idea',
        '.mypy_cache',
        '.next',
        '.nuxt',
        '.pytest_cache',
        '.ruff_cache',
        '.svn',
        '.tox',
        '.turbo',
        '.venv',
        '.vscode',
        '__pycache__',
        'bin',
        'build',
        'coverage',
        'dist',
        'env',
        'node_modules',
        'obj',
        'out',
        'site-packages',
        'target',
        'temp',
        'tmp',
        'venv',
    }
)


class GitProvider(Protocol):
    def clone(self, job: IndexingJob) -> ClonedRepository:
        """Clone a repository and return the filtered workspace snapshot."""


class GitPythonProvider:
    def __init__(
        self,
        workspace_root: Path | None = None,
        allowed_extensions: frozenset[str] = DEFAULT_ALLOWED_EXTENSIONS,
        allowed_filenames: frozenset[str] = DEFAULT_ALLOWED_FILENAMES,
        blocked_directories: frozenset[str] = DEFAULT_BLOCKED_DIRECTORIES,
    ) -> None:
        self._workspace_root = workspace_root or Path(tempfile.gettempdir()) / 'codeindex-rag'
        self._allowed_extensions = {extension.lower() for extension in allowed_extensions}
        self._allowed_filenames = {filename.lower() for filename in allowed_filenames}
        self._blocked_directories = {directory.lower() for directory in blocked_directories}

    def clone(self, job: IndexingJob) -> ClonedRepository:
        workspace_path = self._prepare_workspace(job.job_id)
        repository_path = workspace_path / 'repo'

        self._clone_repository(job.git_url, repository_path)

        repository = Repo(str(repository_path))
        commit_sha = repository.head.commit.hexsha
        indexable_files = self._collect_indexable_files(repository_path)

        return ClonedRepository(
            job_id=job.job_id,
            workspace_path=workspace_path,
            repository_path=repository_path,
            commit_sha=commit_sha,
            indexable_files=indexable_files,
        )

    def _clone_repository(self, git_url: str, repository_path: Path) -> None:
        Repo.clone_from(git_url, str(repository_path), depth=1)

    def _prepare_workspace(self, job_id: str) -> Path:
        workspace_root = self._workspace_root.resolve()
        workspace_root.mkdir(parents=True, exist_ok=True)

        workspace_path = (workspace_root / job_id).resolve()
        if workspace_path.exists():
            self._clear_workspace(workspace_root, workspace_path)

        workspace_path.mkdir(parents=True, exist_ok=True)
        return workspace_path

    def _clear_workspace(self, workspace_root: Path, workspace_path: Path) -> None:
        if not workspace_path.is_relative_to(workspace_root):
            raise ValueError(f'Unsafe workspace path: {workspace_path}')
        shutil.rmtree(workspace_path)

    def _collect_indexable_files(self, repository_path: Path) -> tuple[Path, ...]:
        collected_files: list[Path] = []

        for current_root, dirnames, filenames in os.walk(repository_path):
            dirnames[:] = sorted(
                directory
                for directory in dirnames
                if directory.lower() not in self._blocked_directories
            )

            current_directory = Path(current_root)
            for filename in sorted(filenames):
                relative_path = (current_directory / filename).relative_to(repository_path)
                if self._should_include(relative_path):
                    collected_files.append(repository_path / relative_path)

        return tuple(sorted(collected_files, key=lambda path: path.as_posix()))

    def _should_include(self, relative_path: Path) -> bool:
        if any(part.lower() in self._blocked_directories for part in relative_path.parts[:-1]):
            return False

        filename = relative_path.name.lower()
        if filename in self._allowed_filenames:
            return True

        return relative_path.suffix.lower() in self._allowed_extensions
