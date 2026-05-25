# code-index

A RAG (Retrieval-Augmented Generation) application with a Next.js + Payload CMS app layer.

## Structure

```
├── app/    # Next.js + Payload CMS (UI, collections, business logic APIs)
└── rag/    # Python RAG service (inference API)
```

## Avvio locale (stack completo)

Servono **tre processi** in terminali separati: ChromaDB (Docker), app Next.js e servizio RAG.

### Prerequisiti

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (o Docker Engine) in esecuzione
- Node.js 20+ e pnpm
- Python 3.12 (vedi `rag/.python-version`)
- File di ambiente:
  - `app/.env` o `app/.env.local` (da `app/.env.example`)
  - `rag/.env` (da `rag/.env.example`, con `CHROMA_HOST=localhost` e `CHROMA_PORT=8001`)

### Setup (una tantum)

```bash
cd app && pnpm install
cd rag && python -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Su Windows: `rag\.venv\Scripts\activate` e `pip install -r requirements.txt`.

### Terminale 1 — ChromaDB

Dalla root del repo:

```bash
docker compose -f app/docker-compose.yml up chromadb -d
```

Se `docker compose` non è disponibile, usa `docker-compose` al posto di `docker compose`.

Verifica (Chroma 1.5.x risponde su API v2):

```bash
curl http://localhost:8001/api/v2/heartbeat
```

### Terminale 2 — App (Next.js + Payload)

```bash
cd app
pnpm dev
```

UI: http://localhost:3000 — Admin: http://localhost:3000/admin

### Terminale 3 — RAG (FastAPI)

```bash
cd rag
source .venv/bin/activate   # Windows: .venv\Scripts\activate
python -m uvicorn main:app --reload --env-file .env
```

API: http://localhost:8000

### Riepilogo porte

| Servizio | URL |
| -------- | --- |
| App | http://localhost:3000 |
| RAG | http://localhost:8000 |
| ChromaDB | http://localhost:8001 |

Per fermare ChromaDB: `docker compose -f app/docker-compose.yml stop chromadb`

## Getting started

### App (Next.js + Payload)

```bash
cd app
pnpm install
pnpm dev
```

Visit `http://localhost:3000/admin` to access the Payload admin panel.

### RAG service

```bash
cd rag
pip install -r requirements.txt
uvicorn main:app --reload --env-file .env
```

Vedi anche [rag/README.md](rag/README.md).

## Test coverage

Frontend coverage:

```bash
cd app
pnpm run test:coverage
```

The frontend command generates `app/coverage/index.html` and
`app/coverage/cobertura-coverage.xml`.

Backend coverage:

```bash
cd rag
python -m pip install -r requirements.txt -r requirements-dev.txt
pytest --cov
```

The backend command generates `rag/htmlcov/index.html` and `rag/coverage.xml`.
Both stacks enforce an 80% minimum coverage gate in local runs and GitLab CI.

## Requirements

- Docker (per ChromaDB in dev)
- Python 3.12+ (vedi `rag/.python-version`)
- Node.js 20+
- pnpm
