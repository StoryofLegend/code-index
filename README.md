# code-index

A RAG (Retrieval-Augmented Generation) application with a Next.js + Payload CMS app layer.

## Structure

```
├── app/    # Next.js + Payload CMS (UI, collections, business logic APIs)
└── rag/    # Python RAG service (inference API)
```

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
uvicorn main:app --reload
```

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

- Python 3.11+
- Node.js 20+
- pnpm
