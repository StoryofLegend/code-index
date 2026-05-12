from fastapi import FastAPI
from app.db.chroma import get_chroma_client, get_or_create_collection

app = FastAPI(title="CodeIndex RAG Service")

@app.on_event("startup")
async def startup_event():
    """Verifica connessione a ChromaDB all'avvio."""
    client = get_chroma_client()
    client.heartbeat()           # lancia eccezione se ChromaDB non è raggiungibile
    get_or_create_collection()   # crea la collection se non esiste
    print("ChromaDB raggiungibile e collection 'code_chunks' pronta.")

@app.get("/health")
def health():
    client = get_chroma_client()
    chroma_ok = client.heartbeat() is not None
    return {"status": "ok", "chroma": chroma_ok}
