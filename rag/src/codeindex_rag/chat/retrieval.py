from __future__ import annotations

import logging
import os
from typing import Any, Protocol

import chromadb
from chromadb import Collection

from codeindex_rag.chroma import CODE_CHUNKS_COLLECTION, get_chroma_client
from codeindex_rag.chat.models import ChatSource, RetrievedChunk
from codeindex_rag.indexing.embedding import _build_jina_embedding_function, _collection_name

logger = logging.getLogger(__name__)

DEFAULT_TOP_K = 5


class RetrievalError(RuntimeError):
    """Raised when the vector store cannot be queried."""


class CodeRetriever(Protocol):
    def retrieve(self, repo_id: str, question: str) -> list[RetrievedChunk]:
        """Return relevant indexed code chunks for repo_id and question."""


class ChromaCodeRetriever:
    def __init__(
        self,
        chroma_client: chromadb.ClientAPI | None = None,
        embedding_function: chromadb.EmbeddingFunction | None = None,
        top_k: int | None = None,
    ) -> None:
        self._client = chroma_client or get_chroma_client()
        self._embedding_function = embedding_function or _build_jina_embedding_function()
        configured_top_k = top_k if top_k is not None else int(os.getenv('RAG_RETRIEVAL_TOP_K', str(DEFAULT_TOP_K)))
        self._top_k = max(1, configured_top_k)

    def retrieve(self, repo_id: str, question: str) -> list[RetrievedChunk]:
        normalized_repo_id = str(repo_id)
        primary_error: Exception | None = None

        try:
            primary = self._query_collection(
                collection_name=CODE_CHUNKS_COLLECTION,
                question=question,
                where={'repo_id': normalized_repo_id},
            )
            if primary:
                return primary
        except Exception as error:
            primary_error = error
            if not _is_missing_collection_error(error):
                logger.warning('Primary Chroma retrieval failed for repo %s: %s', normalized_repo_id, error)

        try:
            legacy = self._query_collection(
                collection_name=_collection_name(normalized_repo_id),
                question=question,
                where=None,
            )
            if legacy:
                return legacy
        except Exception as error:
            if primary_error and not _is_missing_collection_error(primary_error):
                raise RetrievalError(f'Unable to query ChromaDB: {primary_error}') from error
            if not _is_missing_collection_error(error):
                raise RetrievalError(f'Unable to query ChromaDB: {error}') from error

        if primary_error and not _is_missing_collection_error(primary_error):
            raise RetrievalError(f'Unable to query ChromaDB: {primary_error}') from primary_error

        return []

    def _query_collection(
        self,
        collection_name: str,
        question: str,
        where: dict[str, str] | None,
    ) -> list[RetrievedChunk]:
        collection = self._get_collection(collection_name)
        query_args: dict[str, Any] = {
            'query_texts': [question],
            'n_results': self._top_k,
            'include': ['documents', 'metadatas', 'distances'],
        }
        if where is not None:
            query_args['where'] = where

        result = collection.query(**query_args)
        return _chunks_from_query_result(result)

    def _get_collection(self, collection_name: str) -> Collection:
        return self._client.get_collection(
            name=collection_name,
            embedding_function=self._embedding_function,
        )


def _chunks_from_query_result(result: dict[str, Any]) -> list[RetrievedChunk]:
    documents = _first_result_list(result.get('documents'))
    metadatas = _first_result_list(result.get('metadatas'))
    distances = _first_result_list(result.get('distances'))

    chunks: list[RetrievedChunk] = []
    seen_sources: set[tuple[str, int | None, int | None]] = set()

    for index, document in enumerate(documents):
        if not isinstance(document, str) or not document.strip():
            continue

        metadata = metadatas[index] if index < len(metadatas) and isinstance(metadatas[index], dict) else {}
        source = _source_from_metadata(metadata)
        if source is None:
            continue

        key = (source.file_path, source.start_line, source.end_line)
        if key in seen_sources:
            continue
        seen_sources.add(key)

        distance = distances[index] if index < len(distances) and isinstance(distances[index], int | float) else None
        score = 1.0 - float(distance) if distance is not None else None
        chunks.append(RetrievedChunk(text=document.strip(), source=source, score=score))

    return chunks


def _source_from_metadata(metadata: dict[str, Any]) -> ChatSource | None:
    file_path = metadata.get('file_path') or metadata.get('filePath')
    if not isinstance(file_path, str) or not file_path.strip():
        return None

    return ChatSource(
        file_path=file_path.strip(),
        start_line=_optional_int(metadata.get('start_line') or metadata.get('startLine')),
        end_line=_optional_int(metadata.get('end_line') or metadata.get('endLine')),
    )


def _optional_int(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def _first_result_list(value: Any) -> list[Any]:
    if isinstance(value, list) and value and isinstance(value[0], list):
        return value[0]
    return []


def _is_missing_collection_error(error: Exception) -> bool:
    text = str(error).casefold()
    return 'does not exist' in text or 'not found' in text or 'collection' in text and 'exist' in text
