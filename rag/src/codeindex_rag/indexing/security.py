from __future__ import annotations

import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Mapping

from codeindex_rag.indexing.models import ClonedRepository

DEFAULT_MAX_REPOSITORY_BYTES = 512 * 1024 * 1024
DEFAULT_MAX_INDEXABLE_FILES = 5_000
DEFAULT_MAX_INDEXABLE_BYTES = 100 * 1024 * 1024
DEFAULT_INDEX_TIMEOUT_SECONDS = 30 * 60


class ControlledIndexingError(RuntimeError):
    def __init__(self, user_message: str, technical_details: Mapping[str, object]) -> None:
        super().__init__(user_message)
        self.user_message = user_message
        self.technical_details = dict(technical_details)


class IndexingLimitExceeded(ControlledIndexingError):
    pass


class IndexingTimeoutExceeded(ControlledIndexingError):
    pass


@dataclass(frozen=True, slots=True)
class IndexingLimits:
    max_repository_bytes: int = DEFAULT_MAX_REPOSITORY_BYTES
    max_indexable_files: int = DEFAULT_MAX_INDEXABLE_FILES
    max_indexable_bytes: int = DEFAULT_MAX_INDEXABLE_BYTES
    timeout_seconds: float = DEFAULT_INDEX_TIMEOUT_SECONDS

    @classmethod
    def from_env(cls) -> 'IndexingLimits':
        return cls(
            max_repository_bytes=_read_positive_int(
                'RAG_INDEX_MAX_REPOSITORY_BYTES',
                DEFAULT_MAX_REPOSITORY_BYTES,
            ),
            max_indexable_files=_read_positive_int(
                'RAG_INDEX_MAX_INDEXABLE_FILES',
                DEFAULT_MAX_INDEXABLE_FILES,
            ),
            max_indexable_bytes=_read_positive_int(
                'RAG_INDEX_MAX_INDEXABLE_BYTES',
                DEFAULT_MAX_INDEXABLE_BYTES,
            ),
            timeout_seconds=_read_positive_float(
                'RAG_INDEX_TIMEOUT_SECONDS',
                DEFAULT_INDEX_TIMEOUT_SECONDS,
            ),
        )


@dataclass(frozen=True, slots=True)
class RepositoryUsage:
    repository_bytes: int
    indexable_files: int
    indexable_bytes: int


class IndexingDeadline:
    def __init__(
        self,
        timeout_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._timeout_seconds = timeout_seconds
        self._clock = clock
        self._started_at = clock()

    def check(self, phase: str) -> None:
        elapsed_seconds = self.elapsed_seconds
        if elapsed_seconds <= self._timeout_seconds:
            return

        raise self.timeout_error(phase)

    @property
    def timeout_seconds(self) -> float:
        return self._timeout_seconds

    @property
    def elapsed_seconds(self) -> float:
        return self._clock() - self._started_at

    def remaining_seconds(self, phase: str) -> float:
        self.check(phase)
        return max(0.0, self._timeout_seconds - self.elapsed_seconds)

    def timeout_error(self, phase: str) -> IndexingTimeoutExceeded:
        elapsed_seconds = self.elapsed_seconds
        return IndexingTimeoutExceeded(
            'Timeout raggiunto. Il repository \u00e8 troppo grande per essere elaborato.',
            {
                'phase': phase,
                'elapsed_seconds': round(elapsed_seconds, 3),
                'timeout_seconds': self._timeout_seconds,
            },
        )


def calculate_repository_usage(repository: ClonedRepository) -> RepositoryUsage:
    return RepositoryUsage(
        repository_bytes=_calculate_directory_size(repository.repository_path),
        indexable_files=len(repository.indexable_files),
        indexable_bytes=sum(_safe_file_size(path) for path in repository.indexable_files),
    )


def validate_repository_usage(usage: RepositoryUsage, limits: IndexingLimits) -> None:
    if usage.repository_bytes > limits.max_repository_bytes:
        raise IndexingLimitExceeded(
            'Repository troppo grande per essere indicizzata.',
            {
                'limit': 'max_repository_bytes',
                'value': usage.repository_bytes,
                'max': limits.max_repository_bytes,
            },
        )

    if usage.indexable_files > limits.max_indexable_files:
        raise IndexingLimitExceeded(
            'Repository troppo grande: contiene troppi file indicizzabili.',
            {
                'limit': 'max_indexable_files',
                'value': usage.indexable_files,
                'max': limits.max_indexable_files,
            },
        )

    if usage.indexable_bytes > limits.max_indexable_bytes:
        raise IndexingLimitExceeded(
            'Repository troppo grande: i file indicizzabili superano il limite configurato.',
            {
                'limit': 'max_indexable_bytes',
                'value': usage.indexable_bytes,
                'max': limits.max_indexable_bytes,
            },
        )


def _calculate_directory_size(root: Path) -> int:
    total = 0
    if not root.exists():
        return total

    for path in root.rglob('*'):
        total += _safe_file_size(path)

    return total


def _safe_file_size(path: Path) -> int:
    try:
        if not path.is_file():
            return 0
        return path.stat().st_size
    except OSError:
        return 0


def _read_positive_int(name: str, fallback: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == '':
        return fallback

    try:
        value = int(raw)
    except ValueError:
        return fallback

    return value if value > 0 else fallback


def _read_positive_float(name: str, fallback: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == '':
        return fallback

    try:
        value = float(raw)
    except ValueError:
        return fallback

    return value if value > 0 else fallback
