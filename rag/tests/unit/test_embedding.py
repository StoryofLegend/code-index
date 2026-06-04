from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, call, patch

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / "src"

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.chunking import RepositoryChunk
from codeindex_rag.indexing.embedding import (
    ChromaEmbeddingService,
    _collection_name,
    _prepare_batch,
)


def _make_chunk(repo_id: str = "repo-1", file_path: str = "src/main.py", start: int = 1, end: int = 10) -> RepositoryChunk:
    return RepositoryChunk(
        text="def hello(): pass",
        repo_id=repo_id,
        file_path=file_path,
        language="python",
        chunk_type="function",
        start_line=start,
        end_line=end,
    )


class CollectionNameTests(unittest.TestCase):
    def test_alphanumeric_repo_id_is_prefixed(self) -> None:
        self.assertEqual(_collection_name("42"), "repo_42")

    def test_special_chars_are_replaced_with_hyphens(self) -> None:
        name = _collection_name("my/repo:name")
        self.assertNotIn("/", name)
        self.assertNotIn(":", name)
        self.assertTrue(name.startswith("repo_"))

    def test_long_repo_id_is_truncated(self) -> None:
        long_id = "a" * 200
        name = _collection_name(long_id)
        self.assertLessEqual(len(name), 63)


class PrepareBatchTests(unittest.TestCase):
    def test_returns_parallel_lists_with_correct_fields(self) -> None:
        chunk = _make_chunk()
        ids, docs, metas = _prepare_batch([chunk])

        self.assertEqual(len(ids), 1)
        self.assertEqual(len(docs), 1)
        self.assertEqual(len(metas), 1)

        self.assertIn("repo-1", ids[0])
        self.assertIn("src/main.py", ids[0])
        self.assertEqual(docs[0], "def hello(): pass")
        self.assertEqual(metas[0]["repo_id"], "repo-1")
        self.assertEqual(metas[0]["language"], "python")

    def test_unique_ids_for_chunks_at_different_lines(self) -> None:
        c1 = _make_chunk(start=1, end=10)
        c2 = _make_chunk(start=11, end=20)
        ids, _, _ = _prepare_batch([c1, c2])
        self.assertNotEqual(ids[0], ids[1])


class ChromaEmbeddingServiceTests(unittest.TestCase):
    def _build_service_with_client(self) -> tuple[ChromaEmbeddingService, MagicMock, MagicMock]:
        import chromadb

        mock_collection = MagicMock()
        mock_client = MagicMock(spec=chromadb.ClientAPI)
        mock_client.get_or_create_collection.return_value = mock_collection
        mock_ef = MagicMock()

        service = ChromaEmbeddingService(
            chroma_client=mock_client,
            embedding_function=mock_ef,
            batch_size=2,
        )
        return service, mock_collection, mock_client

    def _build_service(self) -> tuple[ChromaEmbeddingService, MagicMock]:
        service, mock_collection, _ = self._build_service_with_client()
        return service, mock_collection

    def test_returns_zero_and_calls_progress_100_for_empty_chunks(self) -> None:
        service, _ = self._build_service()
        progress_values: list[int] = []

        count = service.embed_and_store("repo-1", (), progress_callback=lambda p: progress_values.append(p))

        self.assertEqual(count, 0)
        self.assertEqual(progress_values, [100])

    def test_upserts_all_chunks_in_batches(self) -> None:
        service, mock_collection = self._build_service()
        chunks = tuple(_make_chunk(start=i, end=i + 1) for i in range(5))

        count = service.embed_and_store("repo-1", chunks)

        self.assertEqual(count, 5)
        # batch_size=2 → 3 upsert calls (2+2+1)
        self.assertEqual(mock_collection.upsert.call_count, 3)

    def test_progress_callback_reaches_100(self) -> None:
        service, _ = self._build_service()
        chunks = tuple(_make_chunk(start=i, end=i + 1) for i in range(4))
        progress_values: list[int] = []

        service.embed_and_store("repo-1", chunks, progress_callback=lambda p: progress_values.append(p))

        self.assertIn(100, progress_values)
        self.assertTrue(all(0 <= p <= 100 for p in progress_values))

    def test_upsert_failure_propagates(self) -> None:
        service, mock_collection = self._build_service()
        mock_collection.upsert.side_effect = RuntimeError("chroma down")
        chunks = (_make_chunk(),)

        with self.assertRaises(RuntimeError):
            service.embed_and_store("repo-1", chunks)

    def test_upsert_failure_deletes_temporary_collection_without_promoting(self) -> None:
        service, mock_collection, mock_client = self._build_service_with_client()
        mock_collection.upsert.side_effect = RuntimeError("chroma down")
        chunks = (_make_chunk(),)

        with self.assertRaises(RuntimeError):
            service.embed_and_store("repo-1", chunks)

        temporary_name = mock_client.get_or_create_collection.call_args.kwargs["name"]
        self.assertNotEqual(temporary_name, _collection_name("repo-1"))
        mock_collection.modify.assert_not_called()
        mock_client.delete_collection.assert_called_once_with(name=temporary_name)
