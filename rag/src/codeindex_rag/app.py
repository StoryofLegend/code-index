from fastapi import FastAPI

from codeindex_rag.api.routes.indexing import router as indexing_router


def create_app() -> FastAPI:
    app = FastAPI(
        title='CodeIndex RAG Service',
        version='0.1.0',
        docs_url='/docs',
        redoc_url='/redoc',
    )
    app.include_router(indexing_router)
    return app
