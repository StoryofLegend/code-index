from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.chat.retrieval import ChromaCodeRetriever


def query_result(path: str = 'src/auth.py') -> dict:
    return {
        'documents': [['def authenticate(): pass']],
        'metadatas': [[{'repo_id': '42', 'file_path': path, 'start_line': 7, 'end_line': 11}]],
        'distances': [[0.2]],
    }


class ChromaCodeRetrieverTests(unittest.TestCase):
    def test_queries_code_chunks_with_repo_filter(self) -> None:
        collection = MagicMock()
        collection.query.return_value = query_result()
        client = MagicMock()
        client.get_collection.return_value = collection

        retriever = ChromaCodeRetriever(chroma_client=client, embedding_function=MagicMock(), top_k=3)
        chunks = retriever.retrieve('42', 'Come funziona auth?')

        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].source.file_path, 'src/auth.py')
        client.get_collection.assert_called_once()
        collection.query.assert_called_once_with(
            query_texts=['Come funziona auth?'],
            n_results=3,
            include=['documents', 'metadatas', 'distances'],
            where={'repo_id': '42'},
        )

    def test_falls_back_to_legacy_repo_collection_when_primary_is_empty(self) -> None:
        primary = MagicMock()
        primary.query.return_value = {'documents': [[]], 'metadatas': [[]], 'distances': [[]]}
        legacy = MagicMock()
        legacy.query.return_value = query_result(path='legacy.py')
        client = MagicMock()
        client.get_collection.side_effect = [primary, legacy]

        retriever = ChromaCodeRetriever(chroma_client=client, embedding_function=MagicMock(), top_k=5)
        chunks = retriever.retrieve('42', 'Dove sta X?')

        self.assertEqual(chunks[0].source.file_path, 'legacy.py')
        self.assertEqual(client.get_collection.call_count, 2)
        legacy.query.assert_called_once_with(
            query_texts=['Dove sta X?'],
            n_results=5,
            include=['documents', 'metadatas', 'distances'],
        )

    def test_deduplicates_sources_and_skips_incomplete_metadata(self) -> None:
        collection = MagicMock()
        collection.query.return_value = {
            'documents': [['a', 'duplicate', 'missing path']],
            'metadatas': [[
                {'file_path': 'src/a.py', 'start_line': 1, 'end_line': 2},
                {'file_path': 'src/a.py', 'start_line': 1, 'end_line': 2},
                {'start_line': 3, 'end_line': 4},
            ]],
            'distances': [[0.1, 0.2, 0.3]],
        }
        client = MagicMock()
        client.get_collection.return_value = collection

        retriever = ChromaCodeRetriever(chroma_client=client, embedding_function=MagicMock(), top_k=5)
        chunks = retriever.retrieve('42', 'Dove sta A?')

        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].source.file_path, 'src/a.py')


if __name__ == '__main__':
    unittest.main()
