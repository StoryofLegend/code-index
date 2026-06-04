from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.evaluation.models import (
    ChunkInput,
    EvaluationRequest,
    FeatureAnalysis,
    MetricScore,
    NecessityAnalysis,
    RAGXplainScores,
)
from codeindex_rag.evaluation.report import _build_narrative, _pn_label, _unique_files, build_report


def _metric(score: float = 0.8, explanation: str = 'ok') -> MetricScore:
    return MetricScore(score=score, explanation=explanation)


def _ragxplain(ca: float = 0.9, ar: float = 0.8, sim: float = 0.7) -> RAGXplainScores:
    return RAGXplainScores(
        context_adherence=_metric(ca, 'fedele'),
        answer_relevancy=_metric(ar, 'pertinente'),
        similarity=_metric(sim, 'allineato'),
    )


def _feature() -> FeatureAnalysis:
    return FeatureAnalysis(
        query_identifiers=['authenticate'],
        retrieved_identifiers=['authenticate', 'login'],
        precision=0.5,
        recall=1.0,
        top_features=['authenticate'],
    )


def _necessity() -> NecessityAnalysis:
    return NecessityAnalysis(
        key_files=['src/auth.py'],
        full_context_relevance=0.9,
        reduced_context_relevance=0.2,
        probability_of_necessity=0.78,
        performance_shift=0.7,
    )


def _request(
    question: str = 'Come funziona login?',
    answer: str = 'La funzione authenticate gestisce il login.',
    file_paths: list[str] | None = None,
    run_necessity: bool = False,
) -> EvaluationRequest:
    paths = file_paths or ['src/auth.py', 'src/db.py']
    return EvaluationRequest(
        question=question,
        answer=answer,
        chunks=[ChunkInput(text='def x(): pass', file_path=p) for p in paths],
        run_necessity=run_necessity,
    )


class UniqueFilesTests(unittest.TestCase):
    def test_preserves_order_and_deduplicates(self) -> None:
        req = EvaluationRequest(
            question='q',
            answer='a',
            chunks=[
                ChunkInput(text='a', file_path='src/auth.py'),
                ChunkInput(text='b', file_path='src/db.py'),
                ChunkInput(text='c', file_path='src/auth.py'),
            ],
        )
        files = _unique_files(req)
        self.assertEqual(files, ['src/auth.py', 'src/db.py'])

    def test_empty_chunks_returns_empty(self) -> None:
        req = EvaluationRequest(question='q', answer='a', chunks=[])
        self.assertEqual(_unique_files(req), [])


class BuildNarrativeTests(unittest.TestCase):
    def test_includes_question(self) -> None:
        narrative = _build_narrative('Come funziona login?', _ragxplain(), _feature(), None)
        self.assertIn('Come funziona login?', narrative)

    def test_includes_all_three_metrics(self) -> None:
        narrative = _build_narrative('q', _ragxplain(), _feature(), None)
        self.assertIn('Context Adherence', narrative)
        self.assertIn('Answer Relevancy', narrative)
        self.assertIn('Similarity/Alignment', narrative)

    def test_includes_scores_as_formatted_floats(self) -> None:
        narrative = _build_narrative('q', _ragxplain(ca=0.9, ar=0.8, sim=0.7), _feature(), None)
        self.assertIn('0.90', narrative)
        self.assertIn('0.80', narrative)
        self.assertIn('0.70', narrative)

    def test_includes_feature_identifiers(self) -> None:
        narrative = _build_narrative('q', _ragxplain(), _feature(), None)
        self.assertIn('authenticate', narrative)

    def test_omits_necessity_section_when_none(self) -> None:
        narrative = _build_narrative('q', _ragxplain(), _feature(), None)
        self.assertNotIn('Probability of Necessity', narrative)

    def test_includes_necessity_section_when_provided(self) -> None:
        narrative = _build_narrative('q', _ragxplain(), _feature(), _necessity())
        self.assertIn('Probability of Necessity', narrative)
        self.assertIn('Performance Shift', narrative)
        self.assertIn('src/auth.py', narrative)

    def test_necessity_performance_shift_shows_sign(self) -> None:
        narrative = _build_narrative('q', _ragxplain(), _feature(), _necessity())
        self.assertIn('+0.70', narrative)


class PnLabelTests(unittest.TestCase):
    def test_high_pn_label(self) -> None:
        label = _pn_label(0.8)
        self.assertIn('indispensabili', label)

    def test_medium_pn_label(self) -> None:
        label = _pn_label(0.5)
        self.assertIn('significativamente', label)

    def test_low_pn_label(self) -> None:
        label = _pn_label(0.1)
        self.assertIn('limitato', label)


class BuildReportTests(unittest.TestCase):
    def test_report_fields_match_request(self) -> None:
        req = _request(question='Come funziona login?', answer='La funzione gestisce il login.')
        report = build_report(req, _ragxplain(), _feature(), None)

        self.assertEqual(report.question, 'Come funziona login?')
        self.assertEqual(report.answer, 'La funzione gestisce il login.')
        self.assertIsNone(report.necessity)

    def test_report_includes_unique_retrieved_files(self) -> None:
        req = _request(file_paths=['src/auth.py', 'src/db.py', 'src/auth.py'])
        report = build_report(req, _ragxplain(), _feature(), None)
        self.assertEqual(report.retrieved_files, ['src/auth.py', 'src/db.py'])

    def test_report_includes_necessity_when_provided(self) -> None:
        req = _request()
        report = build_report(req, _ragxplain(), _feature(), _necessity())
        self.assertIsNotNone(report.necessity)
        self.assertAlmostEqual(report.necessity.probability_of_necessity, 0.78)

    def test_narrative_is_non_empty_string(self) -> None:
        report = build_report(_request(), _ragxplain(), _feature(), None)
        self.assertIsInstance(report.narrative, str)
        self.assertGreater(len(report.narrative), 50)


if __name__ == '__main__':
    unittest.main()
