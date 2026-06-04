from __future__ import annotations

import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.api.routes.chat import get_chat_answer_generator, get_code_retriever
from codeindex_rag.app import create_app
from codeindex_rag.chat.llm import LLMServiceError, LLMTimeoutError
from codeindex_rag.chat.models import ChatSource, RetrievedChunk
from codeindex_rag.chat.retrieval import RetrievalError


class FakeRetriever:
    def __init__(self, chunks: list[RetrievedChunk] | None = None, error: Exception | None = None) -> None:
        self.chunks = chunks if chunks is not None else [
            RetrievedChunk(
                text='def authenticate(): pass',
                source=ChatSource(file_path='src/auth.py', start_line=1, end_line=3),
            )
        ]
        self.error = error
        self.calls: list[tuple[str, str]] = []

    def retrieve(self, repo_id: str, question: str) -> list[RetrievedChunk]:
        self.calls.append((repo_id, question))
        if self.error:
            raise self.error
        return self.chunks


class FakeAnswerGenerator:
    def __init__(self, answer: str = 'La funzione authenticate gestisce il login.', error: Exception | None = None) -> None:
        self.answer = answer
        self.error = error

    def generate_answer(self, question, messages, chunks) -> str:  # noqa: ANN001
        if self.error:
            raise self.error
        return self.answer


class ChatEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app()
        self.retriever = FakeRetriever()
        self.generator = FakeAnswerGenerator()
        self.app.dependency_overrides[get_code_retriever] = lambda: self.retriever
        self.app.dependency_overrides[get_chat_answer_generator] = lambda: self.generator
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()

    def test_streams_answer_tokens_and_sources(self) -> None:
        response = self.client.post(
            '/chat',
            json={
                'repo_id': 42,
                'messages': [{'role': 'user', 'content': 'Come funziona login?'}],
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn('text/event-stream', response.headers['content-type'])
        self.assertIn('event: token', response.text)
        self.assertIn('La funzione authenticate', response.text)
        self.assertIn('event: sources', response.text)
        self.assertIn('"filePath": "src/auth.py"', response.text)
        self.assertEqual(self.retriever.calls, [('42', 'Come funziona login?')])

    def test_rejects_empty_user_question(self) -> None:
        response = self.client.post(
            '/chat',
            json={'repo_id': 42, 'messages': [{'role': 'user', 'content': '   '}]},
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['error'], 'invalid_question')
        self.assertEqual(self.retriever.calls, [])

    def test_returns_404_when_no_context_is_available(self) -> None:
        self.retriever.chunks = []

        response = self.client.post(
            '/chat',
            json={'repo_id': 42, 'messages': [{'role': 'user', 'content': 'Dove sta X?'}]},
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()['error'], 'no_relevant_context')

    def test_returns_503_when_retrieval_fails(self) -> None:
        self.retriever.error = RetrievalError('chroma down')

        response = self.client.post(
            '/chat',
            json={'repo_id': 42, 'messages': [{'role': 'user', 'content': 'Dove sta X?'}]},
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()['error'], 'vector_store_error')

    def test_returns_504_when_llm_times_out(self) -> None:
        self.generator.error = LLMTimeoutError('groq timeout')

        response = self.client.post(
            '/chat',
            json={'repo_id': 42, 'messages': [{'role': 'user', 'content': 'Dove sta X?'}]},
        )

        self.assertEqual(response.status_code, 504)
        self.assertEqual(response.json()['error'], 'llm_timeout')

    def test_returns_502_when_llm_fails(self) -> None:
        self.generator.error = LLMServiceError('groq error')

        response = self.client.post(
            '/chat',
            json={'repo_id': 42, 'messages': [{'role': 'user', 'content': 'Dove sta X?'}]},
        )

        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json()['error'], 'llm_error')


if __name__ == '__main__':
    unittest.main()
