from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.evaluation.models import ChunkInput
from codeindex_rag.evaluation.necessity import _text_similarity, compute_necessity


def _chunk(text: str, file_path: str = 'src/a.py', score: float = 0.5) -> ChunkInput:
    return ChunkInput(text=text, file_path=file_path, score=score)


class TextSimilarityTests(unittest.TestCase):
    def test_identical_texts_score_one(self) -> None:
        sim = _text_similarity('authenticate login password', 'authenticate login password')
        self.assertAlmostEqual(sim, 1.0, places=5)

    def test_unrelated_texts_score_near_zero(self) -> None:
        sim = _text_similarity('banana orange mango', 'database connection pool')
        self.assertLess(sim, 0.2)

    def test_partial_overlap_gives_intermediate_score(self) -> None:
        sim = _text_similarity('authenticate user login', 'login service handler')
        self.assertGreater(sim, 0.0)
        self.assertLess(sim, 1.0)

    def test_empty_text_a_returns_zero(self) -> None:
        self.assertAlmostEqual(_text_similarity('', 'something'), 0.0)

    def test_empty_text_b_returns_zero(self) -> None:
        self.assertAlmostEqual(_text_similarity('something', ''), 0.0)

    def test_result_is_bounded(self) -> None:
        sim = _text_similarity('abc def', 'ghi jkl')
        self.assertGreaterEqual(sim, 0.0)
        self.assertLessEqual(sim, 1.0)


class ComputeNecessityTests(unittest.TestCase):
    def test_key_files_come_from_highest_scoring_chunks(self) -> None:
        chunks = [
            _chunk('authenticate user token', file_path='src/auth.py', score=0.9),
            _chunk('database connection pool', file_path='src/db.py', score=0.3),
            _chunk('render template html', file_path='src/view.py', score=0.1),
        ]
        result = compute_necessity('user authentication token', chunks)
        self.assertIn('src/auth.py', result.key_files)

    def test_single_chunk_is_its_own_key(self) -> None:
        chunks = [_chunk('authenticate user', file_path='src/auth.py', score=0.8)]
        result = compute_necessity('user authentication', chunks)
        self.assertEqual(result.key_files, ['src/auth.py'])
        self.assertAlmostEqual(result.reduced_context_relevance, 0.0)
        self.assertGreaterEqual(result.probability_of_necessity, 0.0)
        self.assertLessEqual(result.probability_of_necessity, 1.0)

    def test_pn_is_high_when_key_file_covers_answer(self) -> None:
        key_text = 'authenticate login token user session verify'
        answer = 'authenticate login token user session verify'
        chunks = [
            _chunk(key_text, file_path='src/auth.py', score=0.95),
            _chunk('unrelated code function', file_path='src/other.py', score=0.1),
            _chunk('something else entirely', file_path='src/misc.py', score=0.05),
        ]
        result = compute_necessity(answer, chunks)
        self.assertGreater(result.probability_of_necessity, 0.3)

    def test_pn_is_bounded_between_zero_and_one(self) -> None:
        chunks = [
            _chunk('aaa bbb ccc', score=0.9),
            _chunk('ddd eee fff', score=0.5),
            _chunk('ggg hhh iii', score=0.1),
        ]
        result = compute_necessity('aaa ddd ggg', chunks)
        self.assertGreaterEqual(result.probability_of_necessity, 0.0)
        self.assertLessEqual(result.probability_of_necessity, 1.0)

    def test_full_relevance_is_always_ge_reduced_or_close(self) -> None:
        chunks = [
            _chunk('user auth token', score=0.8),
            _chunk('user auth token more details', score=0.2),
        ]
        result = compute_necessity('user auth token', chunks)
        self.assertGreaterEqual(result.full_context_relevance, result.reduced_context_relevance - 0.01)

    def test_key_files_are_deduplicated_and_sorted(self) -> None:
        chunks = [
            _chunk('aaa', file_path='src/auth.py', score=0.9),
            _chunk('bbb', file_path='src/auth.py', score=0.85),
            _chunk('ccc', file_path='src/db.py', score=0.1),
        ]
        result = compute_necessity('aaa bbb', chunks)
        self.assertEqual(result.key_files, sorted(set(result.key_files)))
        self.assertEqual(len(result.key_files), len(set(result.key_files)))


if __name__ == '__main__':
    unittest.main()
