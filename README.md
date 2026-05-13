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

## Requirements

- Python 3.11+
- Node.js 20+
- pnpm
