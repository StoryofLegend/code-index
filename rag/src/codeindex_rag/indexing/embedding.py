from __future__ import annotations

import logging
from typing import Iterator, Protocol

import chromadb
from chromadb import Collection

from codeindex_rag.chroma import CODE_CHUNKS_COLLECTION, get_chroma_client
from codeindex_rag.indexing.chunking import RepositoryChunk

logger = logging.getLogger(__name__)

JINA_MODEL_NAME = "jinaai/jina-embeddings-v2-base-code"
CHROMA_COLLECTION_PREFIX = "repo_"
EMBEDDING_BATCH_SIZE = 32


class EmbeddingService(Protocol):
    def embed_and_store(
        self,
        repo_id: str,
        chunks: tuple[RepositoryChunk, ...],
        progress_callback: ProgressCallback | None = None,
    ) -> int:
        """Embed all chunks and write them to the vector store.

        Returns the number of chunks written.
        Calls progress_callback(pct) with 0-100 as work proceeds.
        """


class ProgressCallback(Protocol):
    def __call__(self, progress_pct: int) -> None: ...


class ChromaEmbeddingService:
    """Generates jina-embeddings-v2-base-code vectors and writes to ChromaDB."""

    def __init__(
        self,
        chroma_client: chromadb.ClientAPI | None = None,
        embedding_function: chromadb.EmbeddingFunction | None = None,
        batch_size: int = EMBEDDING_BATCH_SIZE,
    ) -> None:
        self._client = chroma_client or get_chroma_client()
        self._embedding_function = embedding_function or _build_jina_embedding_function()
        self._batch_size = max(1, batch_size)

    def embed_and_store(
        self,
        repo_id: str,
        chunks: tuple[RepositoryChunk, ...],
        progress_callback: ProgressCallback | None = None,
    ) -> int:
        if not chunks:
            if progress_callback:
                progress_callback(100)
            return 0

        collection = self._get_or_create_collection(repo_id)
        total = len(chunks)
        written = 0

        for batch in _batched(chunks, self._batch_size):
            ids, documents, metadatas = _prepare_batch(batch, batch_offset=written)
            collection.upsert(ids=ids, documents=documents, metadatas=metadatas)
            written += len(batch)

            if progress_callback:
                pct = min(99, int(written / total * 100))
                progress_callback(pct)

        if progress_callback:
            progress_callback(100)

        logger.info(
            "Wrote %d chunks to ChromaDB collection %s",
            written,
            CODE_CHUNKS_COLLECTION,
        )
        return written

    def _get_or_create_collection(self, repo_id: str) -> Collection:
        del repo_id
        return self._client.get_or_create_collection(
            name=CODE_CHUNKS_COLLECTION,
            embedding_function=self._embedding_function,
            metadata={"hnsw:space": "cosine"},
        )


# ── helpers ──────────────────────────────────────────────────────────────────

def _collection_name(repo_id: str) -> str:
    # ChromaDB names: 3-63 chars, alphanumeric + hyphens, no consecutive hyphens
    safe = "".join(c if c.isalnum() else "-" for c in str(repo_id))
    safe = safe.strip("-")[:50]
    return f"{CHROMA_COLLECTION_PREFIX}{safe}"


def _prepare_batch(
    batch: list[RepositoryChunk],
    batch_offset: int = 0,
) -> tuple[list[str], list[str], list[dict]]:
    ids: list[str] = []
    documents: list[str] = []
    metadatas: list[dict] = []

    for i, chunk in enumerate(batch):
        chunk_id = (
            f"{chunk.repo_id}::{chunk.file_path}"
            f"::{chunk.start_line}::{chunk.end_line}::{batch_offset + i}"        
        )
        ids.append(chunk_id)
        documents.append(chunk.text)
        metadatas.append(chunk.to_metadata())

    return ids, documents, metadatas


def _batched(items: tuple, size: int) -> Iterator[list]:
    lst = list(items)
    for start in range(0, len(lst), size):
        yield lst[start : start + size]


def _build_jina_embedding_function() -> chromadb.EmbeddingFunction:
    try:
        from chromadb.utils.embedding_functions import (
            HuggingFaceEmbeddingFunction,
        )

        return HuggingFaceEmbeddingFunction(model_name=JINA_MODEL_NAME)
    except Exception as exc:
        logger.warning(
            "HuggingFaceEmbeddingFunction non disponibile (%s), uso il default ChromaDB.",
            exc,
        )
        return chromadb.utils.embedding_functions.DefaultEmbeddingFunction()
