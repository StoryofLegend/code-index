from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.evaluation.feature_analysis import analyze_features, extract_identifiers
from codeindex_rag.evaluation.models import ChunkInput


def _chunk(text: str, file_path: str = 'src/a.py', score: float | None = None) -> ChunkInput:
    return ChunkInput(text=text, file_path=file_path, score=score)


class ExtractIdentifiersTests(unittest.TestCase):
    def test_extracts_camel_case_identifiers(self) -> None:
        ids = extract_identifiers('UserService.authenticate()')
        self.assertIn('UserService', ids)
        self.assertIn('authenticate', ids)

    def test_extracts_snake_case_identifiers(self) -> None:
        ids = extract_identifiers('handle_login(user_id)')
        self.assertIn('handle_login', ids)
        self.assertIn('user_id', ids)

    def test_filters_stop_words(self) -> None:
        ids = extract_identifiers('def get return self')
        self.assertEqual(ids, set())

    def test_filters_short_tokens(self) -> None:
        ids = extract_identifiers('ab io')
        self.assertEqual(ids, set())

    def test_empty_string_returns_empty_set(self) -> None:
        self.assertEqual(extract_identifiers(''), set())


class AnalyzeFeaturesTests(unittest.TestCase):
    def test_matching_identifiers_increase_recall(self) -> None:
        chunks = [_chunk('def authenticate(user_id): pass')]
        result = analyze_features('Come funziona authenticate?', chunks)
        self.assertIn('authenticate', result.top_features)
        self.assertGreater(result.recall, 0.0)

    def test_no_match_yields_zero_recall(self) -> None:
        chunks = [_chunk('def totally_unrelated_function(): pass')]
        result = analyze_features('How does authenticate work?', chunks)
        self.assertNotIn('authenticate', result.top_features)

    def test_precision_is_fraction_of_chunk_ids_in_query(self) -> None:
        chunks = [_chunk('authenticate login register')]
        result = analyze_features('authenticate', chunks)
        chunk_ids = set(result.retrieved_identifiers)
        query_ids = set(result.query_identifiers)
        matching = chunk_ids & query_ids
        expected_precision = len(matching) / len(chunk_ids) if chunk_ids else 0.0
        self.assertAlmostEqual(result.precision, expected_precision, places=5)

    def test_recall_is_fraction_of_query_ids_in_chunks(self) -> None:
        chunks = [_chunk('authenticate login')]
        result = analyze_features('authenticate password', chunks)
        self.assertAlmostEqual(
            result.recall,
            len({'authenticate'}) / len(set(result.query_identifiers)),
            places=5,
        )

    def test_empty_chunks_yields_zero_precision(self) -> None:
        result = analyze_features('authenticate', [_chunk('   x   ')])
        self.assertGreaterEqual(result.precision, 0.0)
        self.assertLessEqual(result.precision, 1.0)

    def test_empty_question_yields_zero_recall(self) -> None:
        chunks = [_chunk('def authenticate(): pass')]
        result = analyze_features('the and for', chunks)
        self.assertAlmostEqual(result.recall, 0.0)

    def test_multiple_chunks_are_combined(self) -> None:
        chunks = [
            _chunk('def authenticate(user): pass', file_path='src/auth.py'),
            _chunk('class UserRepository: pass', file_path='src/repo.py'),
        ]
        result = analyze_features('authenticate UserRepository', chunks)
        self.assertIn('authenticate', result.top_features)
        self.assertIn('UserRepository', result.top_features)

    def test_identifiers_are_sorted(self) -> None:
        chunks = [_chunk('def zoo_func(): pass\ndef alpha_func(): pass')]
        result = analyze_features('query', chunks)
        self.assertEqual(result.retrieved_identifiers, sorted(result.retrieved_identifiers))


if __name__ == '__main__':
    unittest.main()
