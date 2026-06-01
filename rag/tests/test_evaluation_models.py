from __future__ import annotations

import sys
import unittest
from pathlib import Path

import pytest

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from pydantic import ValidationError

from codeindex_rag.evaluation.models import (
    ChunkInput,
    EvaluationReport,
    EvaluationRequest,
    FeatureAnalysis,
    MetricScore,
    NecessityAnalysis,
    RAGXplainScores,
)


def _metric(score: float = 0.8, explanation: str = 'ok') -> MetricScore:
    return MetricScore(score=score, explanation=explanation)


def _ragxplain() -> RAGXplainScores:
    return RAGXplainScores(
        context_adherence=_metric(0.9),
        answer_relevancy=_metric(0.8),
        similarity=_metric(0.7),
    )


def _feature() -> FeatureAnalysis:
    return FeatureAnalysis(
        query_identifiers=['authenticate'],
        retrieved_identifiers=['authenticate', 'login'],
        precision=0.5,
        recall=1.0,
        top_features=['authenticate'],
    )


class MetricScoreTests(unittest.TestCase):
    def test_valid_score_is_accepted(self) -> None:
        m = MetricScore(score=0.75, explanation='good')
        self.assertAlmostEqual(m.score, 0.75)

    def test_score_below_zero_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            MetricScore(score=-0.1, explanation='bad')

    def test_score_above_one_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            MetricScore(score=1.1, explanation='bad')

    def test_extra_fields_are_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            MetricScore(score=0.5, explanation='ok', extra='field')


class ChunkInputTests(unittest.TestCase):
    def test_minimal_chunk_is_valid(self) -> None:
        chunk = ChunkInput(text='def foo(): pass', file_path='src/foo.py')
        self.assertIsNone(chunk.score)
        self.assertIsNone(chunk.start_line)

    def test_full_chunk_is_valid(self) -> None:
        chunk = ChunkInput(
            text='def foo(): pass',
            file_path='src/foo.py',
            start_line=1,
            end_line=3,
            score=0.9,
        )
        self.assertEqual(chunk.start_line, 1)
        self.assertAlmostEqual(chunk.score, 0.9)

    def test_empty_text_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            ChunkInput(text='', file_path='src/foo.py')


class EvaluationRequestTests(unittest.TestCase):
    def test_valid_request_is_accepted(self) -> None:
        req = EvaluationRequest(
            question='Come funziona login?',
            answer='La funzione authenticate gestisce il login.',
            chunks=[ChunkInput(text='def authenticate(): pass', file_path='src/auth.py')],
        )
        self.assertFalse(req.run_necessity)

    def test_necessity_can_be_enabled(self) -> None:
        req = EvaluationRequest(
            question='q',
            answer='a',
            chunks=[ChunkInput(text='x', file_path='f.py')],
            run_necessity=True,
        )
        self.assertTrue(req.run_necessity)

    def test_empty_question_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            EvaluationRequest(
                question='',
                answer='a',
                chunks=[ChunkInput(text='x', file_path='f.py')],
            )


class NecessityAnalysisTests(unittest.TestCase):
    def test_valid_necessity_analysis(self) -> None:
        n = NecessityAnalysis(
            key_files=['src/auth.py'],
            full_context_relevance=0.9,
            reduced_context_relevance=0.3,
            probability_of_necessity=0.67,
            performance_shift=0.6,
        )
        self.assertAlmostEqual(n.performance_shift, 0.6)

    def test_pn_bounds_are_enforced(self) -> None:
        with self.assertRaises(ValidationError):
            NecessityAnalysis(
                key_files=[],
                full_context_relevance=0.5,
                reduced_context_relevance=0.5,
                probability_of_necessity=1.1,
                performance_shift=0.0,
            )

    def test_performance_shift_can_be_negative(self) -> None:
        n = NecessityAnalysis(
            key_files=[],
            full_context_relevance=0.4,
            reduced_context_relevance=0.5,
            probability_of_necessity=0.0,
            performance_shift=-0.1,
        )
        self.assertAlmostEqual(n.performance_shift, -0.1)


class EvaluationReportTests(unittest.TestCase):
    def test_report_without_necessity(self) -> None:
        report = EvaluationReport(
            question='q',
            answer='a',
            retrieved_files=['src/auth.py'],
            ragxplain=_ragxplain(),
            feature_analysis=_feature(),
            narrative='Report text.',
        )
        self.assertIsNone(report.necessity)

    def test_report_with_necessity(self) -> None:
        necessity = NecessityAnalysis(
            key_files=['src/auth.py'],
            full_context_relevance=0.9,
            reduced_context_relevance=0.2,
            probability_of_necessity=0.78,
            performance_shift=0.7,
        )
        report = EvaluationReport(
            question='q',
            answer='a',
            retrieved_files=['src/auth.py'],
            ragxplain=_ragxplain(),
            feature_analysis=_feature(),
            necessity=necessity,
            narrative='Report text.',
        )
        self.assertIsNotNone(report.necessity)
        self.assertAlmostEqual(report.necessity.probability_of_necessity, 0.78)


if __name__ == '__main__':
    unittest.main()
