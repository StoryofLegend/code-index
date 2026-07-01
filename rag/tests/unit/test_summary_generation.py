from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

TESTS_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = TESTS_ROOT.parent / 'src'

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from codeindex_rag.indexing.models import (
    ClonedRepository,
    IndexingJob,
    RepositorySummary,
    RepositorySummaryContext,
)
from codeindex_rag.indexing.summary_generation import LlamaIndexGroqSummaryGenerator


class LlamaIndexGroqSummaryGeneratorTests(unittest.TestCase):
    def test_generate_uses_fallback_model_when_primary_fails(self) -> None:
        used_models: list[str] = []

        class FakeGroq:
            def __init__(self, model: str, **_: object) -> None:
                self.model = model
                used_models.append(model)

            def structured_predict(self, output_cls, _prompt, **_kwargs):
                if self.model == 'moonshotai/kimi-k2-instruct-0905':
                    raise RuntimeError('model not found')

                return output_cls(
                    description='Repository di test',
                    languages=['TypeScript'],
                    entryPoints=['src/index.ts'],
                    keyDependencies=['next'],
                    architecture='Architettura modulare',
                    folderStructure='src/ contiene il codice applicativo',
                )

        generator = LlamaIndexGroqSummaryGenerator(
            api_key='test-key',
            model='moonshotai/kimi-k2-instruct-0905',
            fallback_model='openai/gpt-oss-120b',
        )

        with patch('codeindex_rag.indexing.summary_generation.Groq', FakeGroq):
            summary = generator.generate(self._build_job(), self._build_repository(), self._build_context())

        self.assertEqual(
            used_models,
            ['moonshotai/kimi-k2-instruct-0905', 'openai/gpt-oss-120b'],
        )
        self.assertEqual(summary.key_dependencies, ['next'])
        self.assertEqual(summary.to_webhook_payload()['entryPoints'], ['src/index.ts'])

    def test_generate_requires_api_key(self) -> None:
        generator = LlamaIndexGroqSummaryGenerator(api_key='', model='openai/gpt-oss-120b')

        with self.assertRaisesRegex(RuntimeError, 'GROQ_API_KEY'):
            generator.generate(self._build_job(), self._build_repository(), self._build_context())

    def _build_job(self) -> IndexingJob:
        return IndexingJob(
            job_id='job-7',
            repo_id='repo-7',
            git_url='https://github.com/example/repo',
            webhook_url='https://app.example.com/api/internal/webhook',
            webhook_secret='secret',
        )

    def _build_repository(self) -> ClonedRepository:
        return ClonedRepository(
            job_id='job-7',
            workspace_path=Path('/tmp/workspace'),
            repository_path=Path('/tmp/workspace/repo'),
            commit_sha='abc123',
            indexable_files=(),
        )

    def _build_context(self) -> RepositorySummaryContext:
        return RepositorySummaryContext(
            readme_excerpt='README',
            manifest_excerpts=(),
            entry_point_excerpts=(),
            directory_tree='src/\n  index.ts',
            detected_languages=('TypeScript',),
            dependency_candidates=('next', 'react'),
        )
