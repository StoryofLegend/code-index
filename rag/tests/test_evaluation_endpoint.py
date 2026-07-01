from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_ROOT = Path(__file__).resolve().parent
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from fastapi.testclient import TestClient

from codeindex_rag.api.routes.evaluation import get_rag_evaluator
from codeindex_rag.app import create_app
from codeindex_rag.evaluation.models import ChunkInput, MetricScore, RAGXplainScores
from codeindex_rag.evaluation.ragxplain import EvaluationError, EvaluationTimeoutError


def _ragxplain(score: float = 0.85) -> RAGXplainScores:
    metric = MetricScore(score=score, explanation='ok')
    return RAGXplainScores(
        context_adherence=metric,
        answer_relevancy=metric,
        similarity=metric,
    )


class FakeEvaluator:
    def __init__(
        self,
        scores: RAGXplainScores | None = None,
        error: Exception | None = None,
    ) -> None:
        self.scores = scores or _ragxplain()
        self.error = error
        self.calls: list[tuple[str, str]] = []

    def evaluate(self, question: str, answer: str, chunks: list[ChunkInput]) -> RAGXplainScores:
        self.calls.append((question, answer))
        if self.error:
            raise self.error
        return self.scores


def _valid_payload(run_necessity: bool = False) -> dict:
    return {
        'question': 'Come funziona la classe UserService?',
        'answer': 'La classe UserService gestisce l\'autenticazione degli utenti.',
        'chunks': [
            {
                'text': 'class UserService:\n    def authenticate(self, user_id): pass',
                'file_path': 'src/user_service.py',
                'score': 0.9,
            },
            {
                'text': 'def login(username, password): pass',
                'file_path': 'src/auth.py',
                'score': 0.7,
            },
        ],
        'run_necessity': run_necessity,
    }


class EvaluationEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app()
        self.evaluator = FakeEvaluator()
        self.app.dependency_overrides[get_rag_evaluator] = lambda: self.evaluator
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()

    def test_returns_evaluation_report_on_valid_request(self) -> None:
        response = self.client.post('/evaluate', json=_valid_payload())

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn('ragxplain', body)
        self.assertIn('feature_analysis', body)
        self.assertIn('narrative', body)
        self.assertEqual(body['question'], 'Come funziona la classe UserService?')

    def test_ragxplain_scores_are_present(self) -> None:
        response = self.client.post('/evaluate', json=_valid_payload())
        body = response.json()

        ragxplain = body['ragxplain']
        self.assertIn('context_adherence', ragxplain)
        self.assertIn('answer_relevancy', ragxplain)
        self.assertIn('similarity', ragxplain)
        self.assertAlmostEqual(ragxplain['context_adherence']['score'], 0.85)

    def test_feature_analysis_is_present(self) -> None:
        response = self.client.post('/evaluate', json=_valid_payload())
        body = response.json()

        fa = body['feature_analysis']
        self.assertIn('precision', fa)
        self.assertIn('recall', fa)
        self.assertIn('top_features', fa)

    def test_necessity_is_null_when_not_requested(self) -> None:
        response = self.client.post('/evaluate', json=_valid_payload(run_necessity=False))
        self.assertIsNone(response.json()['necessity'])

    def test_necessity_is_populated_when_requested(self) -> None:
        response = self.client.post('/evaluate', json=_valid_payload(run_necessity=True))
        necessity = response.json()['necessity']
        self.assertIsNotNone(necessity)
        self.assertIn('probability_of_necessity', necessity)
        self.assertIn('performance_shift', necessity)
        self.assertIn('key_files', necessity)

    def test_returns_400_when_chunks_list_is_empty(self) -> None:
        payload = {
            'question': 'q',
            'answer': 'a',
            'chunks': [],
        }
        response = self.client.post('/evaluate', json=payload)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['error'], 'no_chunks')

    def test_returns_502_when_evaluator_raises_evaluation_error(self) -> None:
        self.evaluator.error = EvaluationError('LLM failure')
        response = self.client.post('/evaluate', json=_valid_payload())
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json()['error'], 'eval_error')

    def test_returns_504_when_evaluator_times_out(self) -> None:
        self.evaluator.error = EvaluationTimeoutError('timed out')
        response = self.client.post('/evaluate', json=_valid_payload())
        self.assertEqual(response.status_code, 504)
        self.assertEqual(response.json()['error'], 'eval_timeout')

    def test_evaluator_receives_correct_question_and_answer(self) -> None:
        self.client.post('/evaluate', json=_valid_payload())
        self.assertEqual(len(self.evaluator.calls), 1)
        question, answer = self.evaluator.calls[0]
        self.assertEqual(question, 'Come funziona la classe UserService?')
        self.assertIn('UserService', answer)

    def test_retrieved_files_are_unique_and_ordered(self) -> None:
        payload = _valid_payload()
        payload['chunks'].append({
            'text': 'extra chunk',
            'file_path': 'src/user_service.py',
            'score': 0.5,
        })
        response = self.client.post('/evaluate', json=payload)
        files = response.json()['retrieved_files']
        self.assertEqual(files, list(dict.fromkeys(files)))
        self.assertIn('src/user_service.py', files)


if __name__ == '__main__':
    unittest.main()
