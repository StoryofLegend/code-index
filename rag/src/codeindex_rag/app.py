from fastapi import FastAPI

from codeindex_rag.api.routes.chat import router as chat_router
from codeindex_rag.api.routes.evaluation import router as evaluation_router
from codeindex_rag.api.routes.indexing import router as indexing_router
from codeindex_rag.chroma import get_or_create_code_chunks_collection, get_chroma_client
from codeindex_rag.api.routes.static_analysis import router as static_analysis_router
from codeindex_rag.api.routes.mcp import router as mcp_router

def create_app() -> FastAPI:
    app = FastAPI(
        title='CodeIndex RAG Service',
        version='0.1.0',
        docs_url='/docs',
        redoc_url='/redoc',
    )
    app.include_router(indexing_router)
    app.include_router(chat_router)
    app.include_router(evaluation_router)
    app.include_router(static_analysis_router)
    app.include_router(mcp_router)

    @app.get('/health')
    def health() -> dict[str, bool | str]:
        client = get_chroma_client()
        client.heartbeat()
        get_or_create_code_chunks_collection()
        return {'status': 'ok', 'chroma': True}

    return app
