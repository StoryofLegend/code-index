"""scripts/smoke_test_pipeline.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

import chromadb
from codeindex_rag.indexing.chunking import RepositoryChunk
from codeindex_rag.indexing.embedding import ChromaEmbeddingService
from codeindex_rag.indexing.models import (
    ClonedRepository, IndexingJob, RepositorySummary, RepositorySummaryContext,
)
from codeindex_rag.indexing.pipeline import RepositoryIndexingPipeline

# --- Stub minimali ---

class FakeGitProvider:
    def clone(self, job):
        repo_path = Path("/tmp/fake-repo")
        repo_path.mkdir(parents=True, exist_ok=True)
        (repo_path / "main.py").write_text("def main(): pass\n")
        return ClonedRepository(
            job_id=job.job_id,
            workspace_path=Path("/tmp"),
            repository_path=repo_path,
            commit_sha="deadbeef",
            indexable_files=(repo_path / "main.py",),
        )

class FakeSummaryContextBuilder:
    def build(self, repo):
        return RepositorySummaryContext(
            readme_excerpt="", manifest_excerpts=(), entry_point_excerpts=(),
            directory_tree="main.py", detected_languages=("python",),
            dependency_candidates=(),
        )

class FakeSummaryGenerator:
    def generate(self, job, repo, ctx):
        return RepositorySummary(
            description="Repo di test",
            languages=["Python"],
            entryPoints=["main.py"],
            keyDependencies=[],
            architecture="monolitico",
            folderStructure="root",
        )

class PrintingWebhookClient:
    def send_cloning_started(self, job):
        print("webhook → cloning")
    def send_summarizing_started(self, job, sha):
        print(f"webhook → summarizing (sha={sha})")
    def send_embedding_started(self, job, summary):
        print(f"webhook → embedding started (desc={summary.description!r})")
    def send_embedding_progress(self, job, pct):
        print(f"webhook → embedding progress {pct}%")
    def send_ready(self, job, chunk_count):
        print(f"webhook → ready (chunks={chunk_count})")
    def send_error(self, job, msg):
        print(f"webhook → ERROR: {msg}")

# --- Esegui ---
job = IndexingJob(
    job_id="job-smoke",
    repo_id="smoke-42",
    git_url="https://github.com/example/repo.git",
    webhook_url="https://example.com/webhook",
    webhook_secret="secret",
)

pipeline = RepositoryIndexingPipeline(
    git_provider=FakeGitProvider(),
    webhook_client=PrintingWebhookClient(),
    summary_context_builder=FakeSummaryContextBuilder(),
    summary_generator=FakeSummaryGenerator(),
    embedding_service=ChromaEmbeddingService(
        chroma_client=chromadb.EphemeralClient(),
        batch_size=1,
    ),
)

pipeline.run(job)
print("\nFatto.")
