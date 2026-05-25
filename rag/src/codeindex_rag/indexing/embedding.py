from __future__ import annotations

import logging
from uuid import uuid4
from typing import Iterator, Protocol

import chromadb
from chromadb import Collection

from codeindex_rag.chroma import get_chroma_client
from codeindex_rag.indexing.chunking import RepositoryChunk
import os
import chromadb.config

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
    def __call__(self, progress_pct: int) -> None:
        ...


class ChromaEmbeddingService:
    """Generates jina-embeddings-v2-base-code vectors and writes to ChromaDB."""

    def __init__(
        self,
        chroma_client: chromadb.ClientAPI | None = None,
        embedding_function: chromadb.EmbeddingFunction | None = None,
        batch_size: int = EMBEDDING_BATCH_SIZE,
    ) -> None:
       

        self._client = chroma_client or chromadb.HttpClient(
            host=os.getenv("CHROMA_HOST", "localhost"),
            port=int(os.getenv("CHROMA_PORT", "8001")),
            settings=chromadb.config.Settings(anonymized_telemetry=False),
        )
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

        final_collection_name = _collection_name(repo_id)
        temporary_collection_name = _temporary_collection_name(repo_id)
        collection = self._get_or_create_collection_by_name(temporary_collection_name)
        total = len(chunks)
        written = 0
        promoted = False

        try:
            for batch in _batched(chunks, self._batch_size):
                ids, documents, metadatas = _prepare_batch(batch, batch_offset=written)
                collection.upsert(ids=ids, documents=documents, metadatas=metadatas)
                written += len(batch)

                if progress_callback:
                    pct = min(99, int(written / total * 100))
                    progress_callback(pct)

            if progress_callback:
                progress_callback(99)

            self._replace_collection(
                temporary_collection=collection,
                temporary_name=temporary_collection_name,
                final_name=final_collection_name,
            )
            promoted = True
        finally:
            if not promoted:
                self._delete_collection_if_exists(temporary_collection_name)

        if progress_callback:
            progress_callback(100)

        logger.info(
            "Wrote %d chunks to ChromaDB collection %s",
            written,
            final_collection_name,
        )
        return written

    def _get_or_create_collection_by_name(self, name: str) -> Collection:
        return self._client.get_or_create_collection(
            name=name,
            embedding_function=self._embedding_function,
            metadata={"hnsw:space": "cosine"},
        )

    def _replace_collection(
        self,
        temporary_collection: Collection,
        temporary_name: str,
        final_name: str,
    ) -> None:
        self._delete_collection_if_exists(final_name)
        temporary_collection.modify(name=final_name)
        logger.info(
            "Promoted ChromaDB collection %s to %s",
            temporary_name,
            final_name,
        )

    def _delete_collection_if_exists(self, name: str) -> None:
        try:
            self._client.delete_collection(name=name)
        except Exception as error:
            logger.debug("ChromaDB collection %s was not deleted: %s", name, error)


# ── helpers ──────────────────────────────────────────────────────────────────

def _collection_name(repo_id: str) -> str:
    # ChromaDB names: 3-63 chars, alphanumeric + hyphens, no consecutive hyphens
    safe = "".join(c if c.isalnum() else "-" for c in str(repo_id))
    safe = safe.strip("-")[:50]
    return f"{CHROMA_COLLECTION_PREFIX}{safe}"


def _temporary_collection_name(repo_id: str) -> str:
    safe = "".join(c if c.isalnum() else "-" for c in str(repo_id))
    safe = safe.strip("-")[:38] or "repo"
    return f"tmp-{safe}-{uuid4().hex[:8]}"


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


def _build_jina_embedding_function() -> chromadb.EmbeddingFunction:  # pylint: disable=import-outside-toplevel
    try:
        # Optional dependency import is lazy so tests can inject fake embedding functions.
        # pylint: disable-next=import-outside-toplevel
        from chromadb.utils.embedding_functions import (
            HuggingFaceEmbeddingFunction,
        )  # pylint: disable=import-outside-toplevel

        return HuggingFaceEmbeddingFunction(model_name=JINA_MODEL_NAME)
    except Exception as exc:
        logger.warning(
            "HuggingFaceEmbeddingFunction non disponibile (%s), uso il default ChromaDB.",
            exc,
        )
        return chromadb.utils.embedding_functions.DefaultEmbeddingFunction()
