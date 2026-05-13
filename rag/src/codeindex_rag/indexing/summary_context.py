from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Final

try:
    import tomllib
except ModuleNotFoundError:  # pragma: no cover - exercised only on Python < 3.11
    import tomli as tomllib

from codeindex_rag.indexing.models import (
    ClonedRepository,
    RepositoryFileExcerpt,
    RepositorySummaryContext,
)

README_FILENAMES: Final[tuple[str, ...]] = (
    'readme',
    'readme.md',
    'readme.mdx',
    'readme.rst',
    'readme.txt',
)
MANIFEST_FILENAMES: Final[frozenset[str]] = frozenset(
    {
        'package.json',
        'pyproject.toml',
        'requirements.txt',
        'requirements-dev.txt',
        'poetry.lock',
        'cargo.toml',
        'go.mod',
        'pom.xml',
        'build.gradle',
        'build.gradle.kts',
        'composer.json',
        'gemfile',
        'mix.exs',
    }
)
ENTRY_POINT_CANDIDATES: Final[tuple[str, ...]] = (
    '__main__.py',
    'app.py',
    'main.py',
    'manage.py',
    'server.py',
    'wsgi.py',
    'asgi.py',
    'main.go',
    'program.cs',
    'src/app.py',
    'src/index.js',
    'src/index.ts',
    'src/index.tsx',
    'src/main.js',
    'src/main.py',
    'src/main.ts',
    'src/main.tsx',
    'src/server.ts',
    'src/server.js',
)
LANGUAGE_BY_EXTENSION: Final[dict[str, str]] = {
    '.c': 'C',
    '.cc': 'C++',
    '.cpp': 'C++',
    '.cs': 'C#',
    '.css': 'CSS',
    '.go': 'Go',
    '.html': 'HTML',
    '.java': 'Java',
    '.js': 'JavaScript',
    '.jsx': 'JavaScript',
    '.kt': 'Kotlin',
    '.kts': 'Kotlin',
    '.lua': 'Lua',
    '.php': 'PHP',
    '.ps1': 'PowerShell',
    '.py': 'Python',
    '.rb': 'Ruby',
    '.rs': 'Rust',
    '.scss': 'SCSS',
    '.sh': 'Shell',
    '.sql': 'SQL',
    '.swift': 'Swift',
    '.ts': 'TypeScript',
    '.tsx': 'TypeScript',
}
DIRECTORY_TREE_MAX_DEPTH = 3
DIRECTORY_TREE_MAX_LINES = 120
README_MAX_CHARS = 12_000
MANIFEST_MAX_FILES = 6
MANIFEST_MAX_CHARS = 4_000
ENTRY_POINT_MAX_FILES = 6
ENTRY_POINT_MAX_CHARS = 2_000


class RepositorySummaryContextBuilder:
    def build(self, repository: ClonedRepository) -> RepositorySummaryContext:
        relative_files = self._relative_files(repository)
        readme_excerpt = self._build_readme_excerpt(repository.repository_path, relative_files)
        manifest_excerpts = self._build_manifest_excerpts(repository.repository_path, relative_files)
        entry_point_excerpts = self._build_entry_point_excerpts(
            repository.repository_path,
            relative_files,
            manifest_excerpts,
        )

        return RepositorySummaryContext(
            readme_excerpt=readme_excerpt,
            manifest_excerpts=manifest_excerpts,
            entry_point_excerpts=entry_point_excerpts,
            directory_tree=self._build_directory_tree(relative_files),
            detected_languages=self._detect_languages(relative_files),
            dependency_candidates=self._extract_dependency_candidates(manifest_excerpts),
        )

    def _relative_files(self, repository: ClonedRepository) -> tuple[Path, ...]:
        return tuple(
            sorted(
                (path.relative_to(repository.repository_path) for path in repository.indexable_files),
                key=lambda path: path.as_posix(),
            )
        )

    def _build_readme_excerpt(
        self,
        repository_path: Path,
        relative_files: tuple[Path, ...],
    ) -> str:
        readme_files = [
            relative_path
            for relative_path in relative_files
            if relative_path.name.lower() in README_FILENAMES
        ]
        if not readme_files:
            return ''

        sections: list[str] = []
        for relative_path in readme_files[:2]:
            content = self._read_text_file(repository_path / relative_path, README_MAX_CHARS)
            if not content:
                continue
            sections.append(f'FILE: {relative_path.as_posix()}\n{content}')

        return '\n\n'.join(sections)

    def _build_manifest_excerpts(
        self,
        repository_path: Path,
        relative_files: tuple[Path, ...],
    ) -> tuple[RepositoryFileExcerpt, ...]:
        excerpts: list[RepositoryFileExcerpt] = []
        manifest_files = [
            relative_path
            for relative_path in relative_files
            if relative_path.name.lower() in MANIFEST_FILENAMES
        ]

        for relative_path in manifest_files[:MANIFEST_MAX_FILES]:
            content = self._read_text_file(repository_path / relative_path, MANIFEST_MAX_CHARS)
            if not content:
                continue
            excerpts.append(RepositoryFileExcerpt(relative_path=relative_path, content=content))

        return tuple(excerpts)

    def _build_entry_point_excerpts(
        self,
        repository_path: Path,
        relative_files: tuple[Path, ...],
        manifest_excerpts: tuple[RepositoryFileExcerpt, ...],
    ) -> tuple[RepositoryFileExcerpt, ...]:
        manifest_entry_points = self._extract_manifest_entry_points(manifest_excerpts)
        candidate_paths = {Path(candidate) for candidate in ENTRY_POINT_CANDIDATES}
        candidate_paths.update(manifest_entry_points)

        selected_paths: list[Path] = []
        available_paths = set(relative_files)

        for candidate_path in sorted(candidate_paths, key=lambda path: path.as_posix()):
            if candidate_path in available_paths:
                selected_paths.append(candidate_path)

        if not selected_paths:
            selected_paths = self._fallback_entry_points(relative_files)

        excerpts: list[RepositoryFileExcerpt] = []
        for relative_path in selected_paths[:ENTRY_POINT_MAX_FILES]:
            content = self._read_text_file(repository_path / relative_path, ENTRY_POINT_MAX_CHARS)
            if not content:
                continue
            excerpts.append(RepositoryFileExcerpt(relative_path=relative_path, content=content))

        return tuple(excerpts)

    def _fallback_entry_points(self, relative_files: tuple[Path, ...]) -> list[Path]:
        fallback_candidates: list[Path] = []
        preferred_names = ('main', 'index', 'app', 'server')

        for relative_path in relative_files:
            stem = relative_path.stem.lower()
            if stem in preferred_names:
                fallback_candidates.append(relative_path)

        return fallback_candidates

    def _build_directory_tree(self, relative_files: tuple[Path, ...]) -> str:
        tree_lines: list[str] = []
        rendered_nodes: set[Path] = set()

        for relative_path in relative_files:
            parts = relative_path.parts[: DIRECTORY_TREE_MAX_DEPTH + 1]
            for depth, part in enumerate(parts):
                is_leaf = depth == len(relative_path.parts) - 1 or depth == DIRECTORY_TREE_MAX_DEPTH
                prefix = '  ' * depth
                rendered_value = f'{prefix}{part}/' if not is_leaf else f'{prefix}{part}'
                rendered_path = Path(*parts[: depth + 1])

                if rendered_path in rendered_nodes:
                    continue

                tree_lines.append(rendered_value)
                rendered_nodes.add(rendered_path)

                if len(tree_lines) >= DIRECTORY_TREE_MAX_LINES:
                    tree_lines.append('  ...')
                    return '\n'.join(tree_lines)

        return '\n'.join(tree_lines)

    def _detect_languages(self, relative_files: tuple[Path, ...]) -> tuple[str, ...]:
        counts: dict[str, int] = {}

        for relative_path in relative_files:
            language = LANGUAGE_BY_EXTENSION.get(relative_path.suffix.lower())
            if not language:
                continue
            counts[language] = counts.get(language, 0) + 1

        sorted_languages = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
        return tuple(language for language, _count in sorted_languages[:6])

    def _extract_dependency_candidates(
        self,
        manifest_excerpts: tuple[RepositoryFileExcerpt, ...],
    ) -> tuple[str, ...]:
        dependency_names: list[str] = []
        seen_names: set[str] = set()

        for excerpt in manifest_excerpts:
            for dependency_name in self._extract_dependencies_from_manifest(excerpt):
                normalized_name = dependency_name.casefold()
                if normalized_name in seen_names:
                    continue

                dependency_names.append(dependency_name)
                seen_names.add(normalized_name)

                if len(dependency_names) >= 20:
                    return tuple(dependency_names)

        return tuple(dependency_names)

    def _extract_dependencies_from_manifest(
        self,
        manifest_excerpt: RepositoryFileExcerpt,
    ) -> list[str]:
        filename = manifest_excerpt.relative_path.name.lower()
        content = manifest_excerpt.content

        try:
            if filename == 'package.json':
                return self._extract_package_json_dependencies(content)
            if filename == 'pyproject.toml':
                return self._extract_pyproject_dependencies(content)
            if filename == 'requirements.txt' or filename == 'requirements-dev.txt':
                return self._extract_requirements_dependencies(content)
            if filename == 'cargo.toml':
                return self._extract_toml_table_keys(content, ('dependencies', 'dev-dependencies'))
            if filename == 'go.mod':
                return self._extract_go_mod_dependencies(content)
            if filename == 'composer.json':
                return self._extract_composer_dependencies(content)
            if filename == 'gemfile':
                return self._extract_gemfile_dependencies(content)
            if filename == 'pom.xml':
                return self._extract_pom_dependencies(content)
            if filename == 'build.gradle' or filename == 'build.gradle.kts':
                return self._extract_gradle_dependencies(content)
        except Exception:
            return []

        return []

    def _extract_manifest_entry_points(
        self,
        manifest_excerpts: tuple[RepositoryFileExcerpt, ...],
    ) -> set[Path]:
        entry_points: set[Path] = set()

        for excerpt in manifest_excerpts:
            filename = excerpt.relative_path.name.lower()
            content = excerpt.content

            try:
                if filename == 'package.json':
                    entry_points.update(self._extract_package_json_entry_points(content))
                elif filename == 'pyproject.toml':
                    entry_points.update(self._extract_pyproject_entry_points(content))
            except Exception:
                continue

        return entry_points

    def _extract_package_json_dependencies(self, content: str) -> list[str]:
        data = json.loads(content)
        dependency_names: list[str] = []

        for key in ('dependencies', 'devDependencies', 'peerDependencies'):
            values = data.get(key, {})
            if isinstance(values, dict):
                dependency_names.extend(str(name) for name in values.keys())

        return dependency_names

    def _extract_package_json_entry_points(self, content: str) -> set[Path]:
        data = json.loads(content)
        entry_points: set[Path] = set()

        for key in ('main', 'module', 'browser'):
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                entry_points.add(Path(value.strip()))

        bin_config = data.get('bin')
        if isinstance(bin_config, str) and bin_config.strip():
            entry_points.add(Path(bin_config.strip()))
        elif isinstance(bin_config, dict):
            for value in bin_config.values():
                if isinstance(value, str) and value.strip():
                    entry_points.add(Path(value.strip()))

        return entry_points

    def _extract_pyproject_dependencies(self, content: str) -> list[str]:
        data = tomllib.loads(content)
        dependency_names: list[str] = []

        project = data.get('project', {})
        if isinstance(project, dict):
            dependencies = project.get('dependencies', [])
            if isinstance(dependencies, list):
                dependency_names.extend(self._strip_requirement_name(value) for value in dependencies)

        tool = data.get('tool', {})
        if isinstance(tool, dict):
            poetry = tool.get('poetry', {})
            if isinstance(poetry, dict):
                for key in ('dependencies', 'dev-dependencies'):
                    dependency_table = poetry.get(key, {})
                    if isinstance(dependency_table, dict):
                        dependency_names.extend(
                            str(name) for name in dependency_table.keys() if str(name).lower() != 'python'
                        )

        return [name for name in dependency_names if name]

    def _extract_pyproject_entry_points(self, content: str) -> set[Path]:
        data = tomllib.loads(content)
        entry_points: set[Path] = set()

        project = data.get('project', {})
        if isinstance(project, dict):
            scripts = project.get('scripts', {})
            if isinstance(scripts, dict):
                for target in scripts.values():
                    if isinstance(target, str):
                        module_name = target.split(':', maxsplit=1)[0].replace('.', '/')
                        entry_points.add(Path(f'{module_name}.py'))

        return entry_points

    def _extract_requirements_dependencies(self, content: str) -> list[str]:
        dependencies: list[str] = []
        for raw_line in content.splitlines():
            line = raw_line.strip()
            if not line or line.startswith('#') or line.startswith('-'):
                continue
            dependencies.append(self._strip_requirement_name(line))
        return [name for name in dependencies if name]

    def _extract_toml_table_keys(self, content: str, table_names: tuple[str, ...]) -> list[str]:
        data = tomllib.loads(content)
        dependency_names: list[str] = []

        for table_name in table_names:
            values = data.get(table_name, {})
            if isinstance(values, dict):
                dependency_names.extend(str(name) for name in values.keys())

        return dependency_names

    def _extract_go_mod_dependencies(self, content: str) -> list[str]:
        dependency_names: list[str] = []
        in_require_block = False

        for raw_line in content.splitlines():
            line = raw_line.strip()
            if line.startswith('require ('):
                in_require_block = True
                continue
            if in_require_block and line == ')':
                in_require_block = False
                continue
            if line.startswith('require '):
                dependency_names.append(line.removeprefix('require ').split()[0])
                continue
            if in_require_block and line:
                dependency_names.append(line.split()[0])

        return dependency_names

    def _extract_composer_dependencies(self, content: str) -> list[str]:
        data = json.loads(content)
        dependency_names: list[str] = []

        for key in ('require', 'require-dev'):
            values = data.get(key, {})
            if isinstance(values, dict):
                dependency_names.extend(str(name) for name in values.keys())

        return dependency_names

    def _extract_gemfile_dependencies(self, content: str) -> list[str]:
        dependencies: list[str] = []
        for match in re.finditer(r'^\s*gem\s+[\'"]([^\'"]+)[\'"]', content, re.MULTILINE):
            dependencies.append(match.group(1))
        return dependencies

    def _extract_pom_dependencies(self, content: str) -> list[str]:
        dependency_names: list[str] = []
        for group_id, artifact_id in re.findall(
            r'<dependency>.*?<groupId>(.*?)</groupId>.*?<artifactId>(.*?)</artifactId>.*?</dependency>',
            content,
            re.DOTALL,
        ):
            dependency_names.append(f'{group_id}:{artifact_id}')
        return dependency_names

    def _extract_gradle_dependencies(self, content: str) -> list[str]:
        dependency_names: list[str] = []
        for match in re.finditer(r'^\s*(implementation|api|compileOnly|runtimeOnly)\s+[\'"]([^\'"]+)[\'"]', content, re.MULTILINE):
            dependency_names.append(match.group(2))
        return dependency_names

    def _strip_requirement_name(self, requirement: str) -> str:
        return re.split(r'[<>=!~\[\];\s]', requirement, maxsplit=1)[0].strip()

    def _read_text_file(self, path: Path, max_chars: int) -> str:
        try:
            content = path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            try:
                content = path.read_text(encoding='latin-1')
            except UnicodeDecodeError:
                return ''
        except OSError:
            return ''

        return content[:max_chars].strip()
