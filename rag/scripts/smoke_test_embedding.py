"""
Smoke test locale per ChromaEmbeddingService.
Esegui con: python scripts/smoke_test_embedding.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

import chromadb
from codeindex_rag.indexing.chunking import RepositoryChunk
from codeindex_rag.indexing.embedding import ChromaEmbeddingService

# 1. Crea chunks di esempio
chunks = tuple(
    RepositoryChunk(
        text=f"def function_{i}(): return {i}",
        repo_id="smoke-repo",
        file_path=f"src/module_{i}.py",
        language="python",
        chunk_type="function",
        start_line=1,
        end_line=3,
    )
    for i in range(10)
)

# 2. Usa EphemeralClient (in-memory, nessun file su disco)
client = chromadb.EphemeralClient()
service = ChromaEmbeddingService(chroma_client=client, batch_size=3)

progress_log = []
count = service.embed_and_store(
    repo_id="smoke-repo",
    chunks=chunks,
    progress_callback=lambda pct: progress_log.append(pct),
)

print(f"Chunks scritti: {count}")
print(f"Progress ricevuti: {progress_log}")

# 3. Verifica che i dati siano interrogabili
collection = client.get_collection("repo_smoke-repo")
results = collection.query(query_texts=["function that returns a value"], n_results=3)
print(f"\nTop 3 risultati per 'function that returns a value':")
for doc, meta in zip(results["documents"][0], results["metadatas"][0]):
    print(f"  [{meta['file_path']}] {doc}")
