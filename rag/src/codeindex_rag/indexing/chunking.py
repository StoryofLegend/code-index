from __future__ import annotations

import hashlib
import logging
import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol, Sequence

from llama_index.core.base.embeddings.base import BaseEmbedding
from llama_index.core.node_parser import CodeSplitter, SemanticSplitterNodeParser
from llama_index.core.schema import BaseNode, Document, TextNode

from codeindex_rag.indexing.models import ClonedRepository, IndexingJob

logger = logging.getLogger(__name__)

README_PREFIX = 'readme'
MARKDOWN_EXTENSIONS = frozenset({'.md', '.mdx', '.markdown', '.rst'})
LANGUAGE_BY_EXTENSION = {
    '.bash': 'bash',
    '.c': 'c',
    '.cc': 'cpp',
    '.cfg': 'config',
    '.cjs': 'javascript',
    '.cpp': 'cpp',
    '.cs': 'csharp',
    '.css': 'css',
    '.cts': 'typescript',
    '.cxx': 'cpp',
    '.go': 'go',
    '.h': 'c',
    '.hh': 'cpp',
    '.hpp': 'cpp',
    '.html': 'html',
    '.ini': 'config',
    '.java': 'java',
    '.js': 'javascript',
    '.json': 'json',
    '.jsx': 'javascript',
    '.kt': 'kotlin',
    '.kts': 'kotlin',
    '.less': 'css',
    '.lua': 'lua',
    '.m': 'objective-c',
    '.md': 'markdown',
    '.mdx': 'markdown',
    '.mjs': 'javascript',
    '.mm': 'objective-cpp',
    '.mts': 'typescript',
    '.php': 'php',
    '.ps1': 'powershell',
    '.py': 'python',
    '.rb': 'ruby',
    '.rs': 'rust',
    '.sass': 'css',
    '.scala': 'scala',
    '.scss': 'scss',
    '.sh': 'bash',
    '.sql': 'sql',
    '.swift': 'swift',
    '.toml': 'toml',
    '.ts': 'typescript',
    '.tsx': 'tsx',
    '.txt': 'text',
    '.xml': 'xml',
    '.yaml': 'yaml',
    '.yml': 'yaml',
    '.zsh': 'bash',
}
LANGUAGE_BY_FILENAME = {
    'dockerfile': 'dockerfile',
    'gemfile': 'ruby',
    'makefile': 'makefile',
    'podfile': 'ruby',
    'procfile': 'procfile',
    'rakefile': 'ruby',
    'readme': 'markdown',
}
COMMENT_PATTERN = re.compile(r'^\s*(#|//|/\*|\*|"""|\'\'\')')
CLASS_PATTERN = re.compile(
    r'^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?'
    r'(?P<kind>class|interface|struct|trait|enum)\b',
    re.MULTILINE,
)
FUNCTION_PATTERNS = (
    re.compile(r'^\s*(?:async\s+)?def\s+\w+\s*\(', re.MULTILINE),
    re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+\w+\s*\(', re.MULTILINE),
    re.compile(r'^\s*(?:export\s+)?const\s+\w+\s*=\s*(?:async\s+)?\(', re.MULTILINE),
    re.compile(r'^\s*fn\s+\w+\s*\(', re.MULTILINE),
    re.compile(r'^\s*func\s+\w+\s*\(', re.MULTILINE),
    re.compile(
        r'^\s*(?:public|private|protected|internal|static|final|virtual|override|\w+<.*?>|\w+\[\])*'
        r'\s*[\w<>\[\],?]+\s+\w+\s*\([^)]*\)\s*(?:\{|=>|$)',
        re.MULTILINE,
    ),
)
DEFAULT_CODE_CHUNK_LINES = 40
DEFAULT_CODE_CHUNK_LINES_OVERLAP = 15
DEFAULT_MAX_CHARS = 1_500
DEFAULT_HASH_EMBEDDING_DIMENSIONS = 96
TOKEN_PATTERN = re.compile(r'[A-Za-z0-9_./:-]+')


@dataclass(frozen=True, slots=True)
class RepositoryChunk:
    text: str
    repo_id: str
    file_path: str
    language: str
    chunk_type: str
    start_line: int
    end_line: int

    def to_metadata(self) -> dict[str, object]:
        return {
            'repo_id': self.repo_id,
            'file_path': self.file_path,
            'language': self.language,
            'chunk_type': self.chunk_type,
            'start_line': self.start_line,
            'end_line': self.end_line,
        }


class ChunkingService(Protocol):
    def build_chunks(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
    ) -> tuple[RepositoryChunk, ...]:
        """Build chunked repository documents with retrieval metadata."""


class NodeParser(Protocol):
    def get_nodes_from_documents(
        self,
        documents: Sequence[Document],
        show_progress: bool = False,
        **kwargs: Any,
    ) -> list[BaseNode]:
        """Parse documents into nodes."""


class CodeNodeParserFactory(Protocol):
    def create(self, language: str) -> NodeParser:
        """Build a parser for source-like files."""


class MarkdownNodeParserFactory(Protocol):
    def create(self) -> NodeParser:
        """Build a parser for markdown-like files."""


class EmbeddingModelFactory(Protocol):
    def create(self) -> BaseEmbedding:
        """Build the embedding model used by SemanticSplitter."""


class DeterministicTextEmbedding(BaseEmbedding):
    model_name: str = 'codeindex-deterministic-hash'

    def _get_query_embedding(self, query: str) -> list[float]:
        return self._embed_text(query)

    async def _aget_query_embedding(self, query: str) -> list[float]:
        return self._embed_text(query)

    def _get_text_embedding(self, text: str) -> list[float]:
        return self._embed_text(text)

    def _get_text_embeddings(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_text(text) for text in texts]

    def _embed_text(self, text: str) -> list[float]:
        vector = [0.0] * DEFAULT_HASH_EMBEDDING_DIMENSIONS
        tokens = TOKEN_PATTERN.findall(text.lower()) or ['']

        for token in tokens[:512]:
            digest = hashlib.sha256(token.encode('utf-8')).digest()
            bucket = digest[0] % DEFAULT_HASH_EMBEDDING_DIMENSIONS
            sign = -1.0 if digest[1] % 2 else 1.0
            weight = 1.0 + (digest[2] / 255.0)
            vector[bucket] += sign * weight

        norm = math.sqrt(sum(value * value for value in vector)) or 1.0
        return [value / norm for value in vector]


class DeterministicEmbeddingFactory:
    def create(self) -> BaseEmbedding:
        return DeterministicTextEmbedding()


class SlidingWindowCodeParser:
    def __init__(
        self,
        chunk_lines: int = DEFAULT_CODE_CHUNK_LINES,
        chunk_lines_overlap: int = DEFAULT_CODE_CHUNK_LINES_OVERLAP,
        max_chars: int = DEFAULT_MAX_CHARS,
    ) -> None:
        self._chunk_lines = max(1, chunk_lines)
        self._chunk_lines_overlap = max(0, min(chunk_lines_overlap, self._chunk_lines - 1))
        self._max_chars = max_chars

    def get_nodes_from_documents(
        self,
        documents: Sequence[Document],
        show_progress: bool = False,
        **kwargs: Any,
    ) -> list[BaseNode]:
        del show_progress, kwargs

        nodes: list[BaseNode] = []
        for document in documents:
            nodes.extend(self._split_document(document))
        return nodes

    def _split_document(self, document: Document) -> list[BaseNode]:
        text = document.text or ''
        if not text.strip():
            return []

        lines = text.splitlines(keepends=True)
        if not lines:
            return []

        line_offsets = self._line_offsets(lines)
        nodes: list[BaseNode] = []
        start_index = 0

        while start_index < len(lines):
            end_index = start_index
            chunk_char_count = 0

            while end_index < len(lines):
                next_line = lines[end_index]
                next_size = chunk_char_count + len(next_line)
                if end_index > start_index and (
                    (end_index - start_index) >= self._chunk_lines or next_size > self._max_chars
                ):
                    break

                chunk_char_count = next_size
                end_index += 1

            if end_index == start_index:
                end_index += 1

            start_char = line_offsets[start_index]
            end_char = line_offsets[end_index]
            nodes.append(
                TextNode(
                    text=text[start_char:end_char],
                    start_char_idx=start_char,
                    end_char_idx=end_char,
                    metadata=dict(document.metadata),
                )
            )

            if end_index >= len(lines):
                break

            next_start_index = max(end_index - self._chunk_lines_overlap, start_index + 1)
            start_index = next_start_index

        return nodes

    def _line_offsets(self, lines: list[str]) -> list[int]:
        offsets = [0]
        for line in lines:
            offsets.append(offsets[-1] + len(line))
        return offsets


class ParagraphNodeParser:
    def __init__(self, max_chars: int = DEFAULT_MAX_CHARS) -> None:
        self._max_chars = max_chars

    def get_nodes_from_documents(
        self,
        documents: Sequence[Document],
        show_progress: bool = False,
        **kwargs: Any,
    ) -> list[BaseNode]:
        del show_progress, kwargs

        nodes: list[BaseNode] = []
        for document in documents:
            nodes.extend(self._split_document(document))
        return nodes

    def _split_document(self, document: Document) -> list[BaseNode]:
        text = document.text or ''
        if not text.strip():
            return []

        paragraphs = self._extract_paragraphs(text)
        if not paragraphs:
            return [
                TextNode(
                    text=text,
                    start_char_idx=0,
                    end_char_idx=len(text),
                    metadata=dict(document.metadata),
                )
            ]

        nodes: list[BaseNode] = []
        current_start: int | None = None
        current_end = 0
        parts: list[str] = []

        for start_char, end_char, paragraph_text in paragraphs:
            separator = '\n\n' if parts else ''
            candidate_length = len(''.join(parts)) + len(separator) + len(paragraph_text)

            if parts and candidate_length > self._max_chars:
                nodes.append(
                    TextNode(
                        text=''.join(parts),
                        start_char_idx=current_start,
                        end_char_idx=current_end,
                        metadata=dict(document.metadata),
                    )
                )
                current_start = start_char
                current_end = end_char
                parts = [paragraph_text]
                continue

            if current_start is None:
                current_start = start_char
            else:
                parts.append(separator)

            parts.append(paragraph_text)
            current_end = end_char

        if parts and current_start is not None:
            nodes.append(
                TextNode(
                    text=''.join(parts),
                    start_char_idx=current_start,
                    end_char_idx=current_end,
                    metadata=dict(document.metadata),
                )
            )

        return nodes

    def _extract_paragraphs(self, text: str) -> list[tuple[int, int, str]]:
        pattern = re.compile(r'\S.*?(?:(?:\n\s*\n)|\Z)', re.DOTALL)
        paragraphs: list[tuple[int, int, str]] = []

        for match in pattern.finditer(text):
            raw_text = match.group(0)
            paragraph_text = raw_text.rstrip()
            if not paragraph_text:
                continue
            end_char = match.start() + len(paragraph_text)
            paragraphs.append((match.start(), end_char, paragraph_text))

        return paragraphs


class LlamaIndexCodeParserFactory:
    def __init__(
        self,
        chunk_lines: int = DEFAULT_CODE_CHUNK_LINES,
        chunk_lines_overlap: int = DEFAULT_CODE_CHUNK_LINES_OVERLAP,
        max_chars: int = DEFAULT_MAX_CHARS,
    ) -> None:
        self._chunk_lines = chunk_lines
        self._chunk_lines_overlap = chunk_lines_overlap
        self._max_chars = max_chars
        self._cache: dict[str, NodeParser] = {}

    def create(self, language: str) -> NodeParser:
        cached_parser = self._cache.get(language)
        if cached_parser is not None:
            return cached_parser

        try:
            parser_instance = self._load_tree_sitter_parser(language)
            parser = CodeSplitter(
                language=language,
                chunk_lines=self._chunk_lines,
                chunk_lines_overlap=self._chunk_lines_overlap,
                max_chars=self._max_chars,
                parser=parser_instance,
            )
        except Exception as error:
            logger.warning(
                'Falling back to line-based chunking for language %s: %s',
                language,
                error,
            )
            parser = SlidingWindowCodeParser(
                chunk_lines=self._chunk_lines,
                chunk_lines_overlap=self._chunk_lines_overlap,
                max_chars=self._max_chars,
            )

        self._cache[language] = parser
        return parser

    def _load_tree_sitter_parser(self, language: str) -> object:
        import tree_sitter_language_pack  # pylint: disable=import-outside-toplevel

        return tree_sitter_language_pack.get_parser(language)


class LlamaIndexMarkdownParserFactory:
    def __init__(
        self,
        embed_model_factory: EmbeddingModelFactory | None = None,
        breakpoint_percentile_threshold: int = 95,
        buffer_size: int = 1,
    ) -> None:
        self._embed_model_factory = embed_model_factory or DeterministicEmbeddingFactory()
        self._breakpoint_percentile_threshold = breakpoint_percentile_threshold
        self._buffer_size = buffer_size
        self._parser: NodeParser | None = None

    def create(self) -> NodeParser:
        if self._parser is not None:
            return self._parser

        try:
            self._parser = SemanticSplitterNodeParser.from_defaults(
                embed_model=self._embed_model_factory.create(),
                breakpoint_percentile_threshold=self._breakpoint_percentile_threshold,
                buffer_size=self._buffer_size,
            )
        except Exception as error:
            logger.warning(
                'Falling back to paragraph-based markdown chunking: %s',
                error,
            )
            self._parser = ParagraphNodeParser()

        return self._parser


class RepositoryChunkingService:
    def __init__(
        self,
        code_parser_factory: CodeNodeParserFactory | None = None,
        markdown_parser_factory: MarkdownNodeParserFactory | None = None,
    ) -> None:
        self._code_parser_factory = code_parser_factory or LlamaIndexCodeParserFactory()
        self._markdown_parser_factory = markdown_parser_factory or LlamaIndexMarkdownParserFactory()

    def build_chunks(
        self,
        job: IndexingJob,
        repository: ClonedRepository,
    ) -> tuple[RepositoryChunk, ...]:
        chunks: list[RepositoryChunk] = []

        for absolute_path in repository.indexable_files:
            relative_path = absolute_path.relative_to(repository.repository_path)
            file_content = self._read_text_file(absolute_path)
            if not file_content.strip():
                continue

            language = self._detect_language(relative_path)
            parser = self._select_parser(relative_path, language)
            document = Document(
                text=file_content,
                metadata={'file_path': relative_path.as_posix()},
            )

            try:
                nodes = parser.get_nodes_from_documents([document])
            except Exception as error:
                logger.warning(
                    'Parser failed for %s, falling back to a single chunk: %s',
                    relative_path.as_posix(),
                    error,
                )
                nodes = [
                    TextNode(
                        text=file_content,
                        start_char_idx=0,
                        end_char_idx=len(file_content),
                        metadata=dict(document.metadata),
                    )
                ]

            chunks.extend(
                self._build_repository_chunks(
                    repo_id=job.repo_id,
                    relative_path=relative_path,
                    language=language,
                    file_content=file_content,
                    nodes=nodes,
                )
            )

        return tuple(chunks)

    def _select_parser(self, relative_path: Path, language: str) -> NodeParser:
        if self._is_markdown_file(relative_path):
            return self._markdown_parser_factory.create()
        return self._code_parser_factory.create(language)

    def _build_repository_chunks(  # pylint: disable=too-many-arguments,too-many-positional-arguments
        self,
        repo_id: str,
        relative_path: Path,
        language: str,
        file_content: str,
        nodes: Sequence[BaseNode],
    ) -> list[RepositoryChunk]:
        chunks: list[RepositoryChunk] = []
        search_cursor = 0

        for node in nodes:
            chunk_text = self._extract_node_text(node)
            if not chunk_text.strip():
                continue

            start_char, end_char = self._resolve_character_range(
                node=node,
                file_content=file_content,
                chunk_text=chunk_text,
                search_cursor=search_cursor,
            )
            search_cursor = max(search_cursor, end_char)

            chunks.append(
                RepositoryChunk(
                    text=chunk_text.strip(),
                    repo_id=repo_id,
                    file_path=relative_path.as_posix(),
                    language=language,
                    chunk_type=self._detect_chunk_type(relative_path, chunk_text),
                    start_line=self._to_line_number(file_content, start_char),
                    end_line=self._to_line_number(file_content, max(start_char, end_char - 1)),
                )
            )

        return chunks

    def _extract_node_text(self, node: BaseNode) -> str:
        text = getattr(node, 'text', '')
        return text if isinstance(text, str) else ''

    def _resolve_character_range(
        self,
        node: BaseNode,
        file_content: str,
        chunk_text: str,
        search_cursor: int,
    ) -> tuple[int, int]:
        start_char = getattr(node, 'start_char_idx', None)
        end_char = getattr(node, 'end_char_idx', None)

        if isinstance(start_char, int) and isinstance(end_char, int):
            return max(0, start_char), max(start_char, end_char)

        located_start = file_content.find(chunk_text, search_cursor)
        if located_start == -1:
            located_start = file_content.find(chunk_text)
        if located_start == -1:
            return search_cursor, min(len(file_content), search_cursor + len(chunk_text))

        return located_start, located_start + len(chunk_text)

    def _detect_language(self, relative_path: Path) -> str:
        lower_name = relative_path.name.lower()
        if lower_name in LANGUAGE_BY_FILENAME:
            return LANGUAGE_BY_FILENAME[lower_name]

        detected_language = self._detect_tree_sitter_language(relative_path)
        if detected_language:
            return detected_language

        if lower_name.startswith(README_PREFIX):
            return 'markdown'

        return LANGUAGE_BY_EXTENSION.get(relative_path.suffix.lower(), 'text')

    def _detect_tree_sitter_language(self, relative_path: Path) -> str | None:
        try:
            from tree_sitter_language_pack import (  # pylint: disable=import-outside-toplevel
                detect_language_from_path,
            )
        except ImportError:
            return None

        detected_language = detect_language_from_path(relative_path.as_posix())
        if not isinstance(detected_language, str) or not detected_language.strip():
            return None

        return detected_language.strip().lower()

    def _is_markdown_file(self, relative_path: Path) -> bool:
        lower_name = relative_path.name.lower()
        return lower_name.startswith(README_PREFIX) or relative_path.suffix.lower() in MARKDOWN_EXTENSIONS

    def _detect_chunk_type(self, relative_path: Path, chunk_text: str) -> str:
        if self._is_markdown_file(relative_path):
            return 'readme' if relative_path.name.lower().startswith(README_PREFIX) else 'documentation'

        header = '\n'.join(
            line for line in chunk_text.splitlines() if line.strip()
        )

        if not header:
            return 'module'

        class_match = CLASS_PATTERN.search(header)
        if class_match is not None:
            matched_kind = class_match.group('kind')
            return 'class' if matched_kind in {'class', 'interface', 'struct', 'trait'} else matched_kind

        for pattern in FUNCTION_PATTERNS:
            if pattern.search(header):
                return 'function'

        first_line = header.splitlines()[0]
        if COMMENT_PATTERN.match(first_line):
            return 'comment'

        return 'module'

    def _to_line_number(self, file_content: str, char_index: int) -> int:
        bounded_index = min(max(char_index, 0), len(file_content))
        return file_content.count('\n', 0, bounded_index) + 1

    def _read_text_file(self, path: Path) -> str:
        try:
            return path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            try:
                return path.read_text(encoding='latin-1')
            except UnicodeDecodeError:
                return ''
        except OSError:
            return ''
