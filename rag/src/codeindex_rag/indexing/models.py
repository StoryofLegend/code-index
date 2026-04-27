from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator


class IndexRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    repo_id: int | str
    git_url: str = Field(min_length=1)
    webhook_url: HttpUrl
    webhook_secret: str = Field(min_length=1)
    index_run_id: str | None = None


class IndexAcceptedResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')

    job_id: str


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')

    error: str


class RepositorySummary(BaseModel):
    model_config = ConfigDict(extra='forbid', populate_by_name=True)

    description: str = Field(min_length=1)
    languages: list[str] = Field(default_factory=list)
    entry_points: list[str] = Field(default_factory=list, alias='entryPoints')
    key_dependencies: list[str] = Field(default_factory=list, alias='keyDependencies')
    architecture: str = Field(min_length=1)
    folder_structure: str = Field(min_length=1, alias='folderStructure')

    @field_validator('description', 'architecture', 'folder_structure', mode='before')
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        if not isinstance(value, str):
            raise TypeError('Expected a string value')
        return value.strip()

    @field_validator('languages', 'entry_points', 'key_dependencies', mode='before')
    @classmethod
    def _normalize_text_list(cls, value: Any) -> list[str]:
        if value is None:
            return []

        if not isinstance(value, list):
            raise TypeError('Expected a list of strings')

        normalized_items: list[str] = []
        seen_items: set[str] = set()

        for item in value:
            if not isinstance(item, str):
                continue

            normalized_item = item.strip()
            if not normalized_item:
                continue

            normalized_key = normalized_item.casefold()
            if normalized_key in seen_items:
                continue

            normalized_items.append(normalized_item)
            seen_items.add(normalized_key)

        return normalized_items

    def to_webhook_payload(self) -> dict[str, Any]:
        return self.model_dump(mode='json', by_alias=True)


@dataclass(frozen=True, slots=True)
class IndexingJob:
    job_id: str
    repo_id: str
    git_url: str
    webhook_url: str
    webhook_secret: str
    index_run_id: str | None = None

    @classmethod
    def from_request(cls, request: IndexRequest, job_id: str) -> 'IndexingJob':
        run_id = (request.index_run_id or '').strip() or None
        return cls(
            job_id=job_id,
            repo_id=str(request.repo_id),
            git_url=request.git_url.strip(),
            webhook_url=str(request.webhook_url),
            webhook_secret=request.webhook_secret,
            index_run_id=run_id,
        )


@dataclass(frozen=True, slots=True)
class ClonedRepository:
    job_id: str
    workspace_path: Path
    repository_path: Path
    commit_sha: str
    indexable_files: tuple[Path, ...]


@dataclass(frozen=True, slots=True)
class RepositoryFileExcerpt:
    relative_path: Path
    content: str


@dataclass(frozen=True, slots=True)
class RepositorySummaryContext:
    readme_excerpt: str
    manifest_excerpts: tuple[RepositoryFileExcerpt, ...]
    entry_point_excerpts: tuple[RepositoryFileExcerpt, ...]
    directory_tree: str
    detected_languages: tuple[str, ...]
    dependency_candidates: tuple[str, ...]

    def prompt_args(self) -> dict[str, str]:
        return {
            'readme_excerpt': self.readme_excerpt or 'Nessun README rilevante trovato.',
            'manifest_excerpts': self.render_manifest_excerpts(),
            'entry_point_excerpts': self.render_entry_point_excerpts(),
            'directory_tree': self.directory_tree or 'Nessuna struttura cartelle disponibile.',
            'detected_languages': ', '.join(self.detected_languages) or 'Non determinabile',
            'dependency_candidates': ', '.join(self.dependency_candidates) or 'Non determinabile',
        }

    def render_manifest_excerpts(self) -> str:
        return self._render_excerpts(
            self.manifest_excerpts,
            fallback='Nessun manifest dipendenze rilevante trovato.',
        )

    def render_entry_point_excerpts(self) -> str:
        return self._render_excerpts(
            self.entry_point_excerpts,
            fallback='Nessun entry point evidente trovato.',
        )

    def _render_excerpts(
        self,
        excerpts: tuple[RepositoryFileExcerpt, ...],
        fallback: str,
    ) -> str:
        if not excerpts:
            return fallback

        rendered_sections: list[str] = []
        for excerpt in excerpts:
            rendered_sections.append(f'FILE: {excerpt.relative_path.as_posix()}\n{excerpt.content}')

        return '\n\n'.join(rendered_sections)
