import sys
import os

# Configura l'override per leggere dal localhost sulla porta corretta di Docker
def get_chroma_client_override():
    import chromadb
    from chromadb.config import Settings
    return chromadb.HttpClient(
        host="localhost",
        port=8001,
        settings=Settings(anonymized_telemetry=False)
    )

# Sostituiamo la funzione originale nel modulo app
import app.db.chroma
app.db.chroma.get_chroma_client = get_chroma_client_override

# Importiamo la pipeline
from codeindex_rag.static_analysis.pipeline import StaticAnalysisPipeline, RepositoryNotIndexedError

pipeline = StaticAnalysisPipeline()

# Caso 1: repo esistente
try:
    result = pipeline.run(repo_id="21a25616-b756-4cbb-b38d-01aa3f854753", target="repo")
    print(f"\n✅ SUCCESS: Analizzati {result.analyzed_files} file. Righe totali: {result.analyzed_lines}")
    print(f"Findings trovati: {len(result.findings)}")
    for f in result.findings:
        print(f"- [{f.severity.upper()}] {f.file_path}:{f.line} -> {f.description}")
except Exception as e:
    print(f"❌ Errore imprevisto nel Caso 1: {e}")

print("-" * 50)

# Caso 2: repo non esistente
try:
    pipeline.run(repo_id="repo_inesistente_xyz", target="repo")
    print("❌ ERRORE: doveva lanciare RepositoryNotIndexedError")
except RepositoryNotIndexedError:
    print("✅ OK: RepositoryNotIndexedError lanciata correttamente")
