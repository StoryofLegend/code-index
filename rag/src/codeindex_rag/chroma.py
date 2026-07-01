from __future__ import annotations

import os

import chromadb
from chromadb import Collection
from chromadb.config import Settings

CODE_CHUNKS_COLLECTION = 'code_chunks'
DEFAULT_CHROMA_PATH = './chroma_db'

_client: chromadb.ClientAPI | None = None


def get_chroma_client() -> chromadb.ClientAPI:
    """Return a process-wide Chroma client.

    Docker uses CHROMA_HOST/CHROMA_PORT to reach the Chroma service. Local test
    and smoke runs can omit CHROMA_HOST and use the embedded persistent client.
    """
    global _client

    if _client is not None:
        return _client

    settings = Settings(anonymized_telemetry=False)
    host = (os.getenv('CHROMA_HOST') or '').strip()

    if host:
        _client = chromadb.HttpClient(
            host=host,
            port=int(os.getenv('CHROMA_PORT', '8000')),
            settings=settings,
        )
        return _client

    _client = chromadb.PersistentClient(
        path=os.getenv('CHROMA_PATH', DEFAULT_CHROMA_PATH),
        settings=settings,
    )
    return _client


def get_or_create_code_chunks_collection(
    embedding_function: chromadb.EmbeddingFunction | None = None,
) -> Collection:
    kwargs = {
        'name': CODE_CHUNKS_COLLECTION,
        'metadata': {'hnsw:space': 'cosine'},
    }
    if embedding_function is not None:
        kwargs['embedding_function'] = embedding_function
    return get_chroma_client().get_or_create_collection(**kwargs)
