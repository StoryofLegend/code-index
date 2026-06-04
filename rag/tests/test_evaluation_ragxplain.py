from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.evaluation.models import ChunkInput
from codeindex_rag.evaluation.ragxplain import (
    EvaluationError,
    EvaluationTimeoutError,
    GroqRAGEvaluator,
    _build_eval_prompt,
    _parse_metric,
    _parse_scores,
)


def _chunk(text: str = 'def authenticate(): pass', file_path: str = 'src/auth.py') -> ChunkInput:
    return ChunkInput(text=text, file_path=file_path)


VALID_JSON = '''{
  "context_adherence": {"score": 0.9, "explanation": "Tutto tracciabile al codice."},
  "answer_relevancy": {"score": 0.8, "explanation": "Risposta pertinente."},
  "similarity": {"score": 0.7, "explanation": "Buon allineamento."}
}'''


class ParseScoresTests(unittest.TestCase):
    def test_parses_valid_json(self) -> None:
        scores = _parse_scores(VALID_JSON)
        self.assertAlmostEqual(scores.context_adherence.score, 0.9)
        self.assertAlmostEqual(scores.answer_relevancy.score, 0.8)
        self.assertAlmostEqual(scores.similarity.score, 0.7)

    def test_parses_json_wrapped_in_markdown(self) -> None:
        text = f'```json\n{VALID_JSON}\n```'
        scores = _parse_scores(text)
        self.assertAlmostEqual(scores.context_adherence.score, 0.9)

    def test_parses_json_with_leading_text(self) -> None:
        text = f'Ecco la valutazione:\n{VALID_JSON}'
        scores = _parse_scores(text)
        self.assertAlmostEqual(scores.answer_relevancy.score, 0.8)

    def test_raises_on_missing_json(self) -> None:
        with self.assertRaises(EvaluationError):
            _parse_scores('Nessun JSON qui.')

    def test_raises_on_malformed_json(self) -> None:
        with self.assertRaises(EvaluationError):
            _parse_scores('{context_adherence: bad}')

    def test_clamps_score_above_one(self) -> None:
        text = '{"context_adherence": {"score": 1.5, "explanation": "x"}, "answer_relevancy": {"score": 0.5, "explanation": "y"}, "similarity": {"score": 0.5, "explanation": "z"}}'
        scores = _parse_scores(text)
        self.assertAlmostEqual(scores.context_adherence.score, 1.0)

    def test_clamps_score_below_zero(self) -> None:
        text = '{"context_adherence": {"score": -0.1, "explanation": "x"}, "answer_relevancy": {"score": 0.5, "explanation": "y"}, "similarity": {"score": 0.5, "explanation": "z"}}'
        scores = _parse_scores(text)
        self.assertAlmostEqual(scores.context_adherence.score, 0.0)


class ParseMetricTests(unittest.TestCase):
    def test_valid_dict_returns_metric(self) -> None:
        metric = _parse_metric({'score': 0.75, 'explanation': 'buono'})
        self.assertAlmostEqual(metric.score, 0.75)
        self.assertEqual(metric.explanation, 'buono')

    def test_missing_explanation_defaults_to_empty(self) -> None:
        metric = _parse_metric({'score': 0.5})
        self.assertEqual(metric.explanation, '')

    def test_non_dict_raises_evaluation_error(self) -> None:
        with self.assertRaises(EvaluationError):
            _parse_metric('not a dict')

    def test_invalid_score_type_raises_evaluation_error(self) -> None:
        with self.assertRaises(EvaluationError):
            _parse_metric({'score': 'not-a-number', 'explanation': 'x'})


class BuildEvalPromptTests(unittest.TestCase):
    def test_prompt_includes_question_and_answer(self) -> None:
        prompt = _build_eval_prompt('Come funziona login?', 'La funzione authenticate...', [_chunk()])
        self.assertIn('Come funziona login?', prompt)
        self.assertIn('La funzione authenticate...', prompt)

    def test_prompt_includes_file_paths(self) -> None:
        prompt = _build_eval_prompt('q', 'a', [_chunk(file_path='src/auth.py')])
        self.assertIn('src/auth.py', prompt)

    def test_prompt_mentions_all_three_metrics(self) -> None:
        prompt = _build_eval_prompt('q', 'a', [_chunk()])
        self.assertIn('context_adherence', prompt)
        self.assertIn('answer_relevancy', prompt)
        self.assertIn('similarity', prompt)


class GroqRAGEvaluatorTests(unittest.TestCase):
    def _make_evaluator(self, api_key: str = 'test-key') -> GroqRAGEvaluator:
        return GroqRAGEvaluator(
            api_key=api_key,
            model='test-model',
            fallback_model='fallback-model',
            timeout_seconds=10.0,
        )

    def test_raises_when_no_api_key(self) -> None:
        evaluator = GroqRAGEvaluator(api_key='', model='m', fallback_model='f')
        with self.assertRaises(EvaluationError):
            evaluator.evaluate('q', 'a', [_chunk()])

    def test_returns_scores_on_valid_llm_response(self) -> None:
        evaluator = self._make_evaluator()
        fake_response = MagicMock()
        fake_response.text = VALID_JSON

        with patch('codeindex_rag.evaluation.ragxplain.Groq') as MockGroq:
            MockGroq.return_value.complete.return_value = fake_response
            scores = evaluator.evaluate('q', 'a', [_chunk()])

        self.assertAlmostEqual(scores.context_adherence.score, 0.9)
        self.assertAlmostEqual(scores.answer_relevancy.score, 0.8)

    def test_tries_fallback_model_on_primary_failure(self) -> None:
        evaluator = self._make_evaluator()
        fake_response = MagicMock()
        fake_response.text = VALID_JSON

        call_count = 0

        def side_effect(**kwargs: object) -> MagicMock:
            nonlocal call_count
            call_count += 1
            mock = MagicMock()
            if call_count == 1:
                mock.complete.side_effect = RuntimeError('model failure')
            else:
                mock.complete.return_value = fake_response
            return mock

        with patch('codeindex_rag.evaluation.ragxplain.Groq', side_effect=side_effect):
            scores = evaluator.evaluate('q', 'a', [_chunk()])

        self.assertEqual(call_count, 2)
        self.assertAlmostEqual(scores.context_adherence.score, 0.9)

    def test_raises_evaluation_timeout_error_on_timeout(self) -> None:
        evaluator = self._make_evaluator()

        with patch('codeindex_rag.evaluation.ragxplain.Groq') as MockGroq:
            MockGroq.return_value.complete.side_effect = TimeoutError('timed out')
            with self.assertRaises(EvaluationTimeoutError):
                evaluator.evaluate('q', 'a', [_chunk()])

    def test_raises_evaluation_error_when_both_models_fail(self) -> None:
        evaluator = self._make_evaluator()

        with patch('codeindex_rag.evaluation.ragxplain.Groq') as MockGroq:
            MockGroq.return_value.complete.side_effect = RuntimeError('always fails')
            with self.assertRaises(EvaluationError):
                evaluator.evaluate('q', 'a', [_chunk()])

    def test_candidate_models_deduplicates(self) -> None:
        evaluator = GroqRAGEvaluator(
            api_key='k', model='same-model', fallback_model='same-model',
        )
        self.assertEqual(evaluator._candidate_models(), ('same-model',))


if __name__ == '__main__':
    unittest.main()
