# RAG Service

Servizio FastAPI che espone gli endpoint di orchestrazione per la pipeline di indicizzazione.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Avvio locale

```bash
python -m uvicorn main:app --reload
```

## Struttura

```text
rag/
  main.py
  requirements.txt
  src/
    codeindex_rag/
      ...
  tests/
```

Il servizio espone `POST /index`, che accetta il payload definito in [docs/api-contracts.md](../docs/api-contracts.md) e mette in coda il job di indicizzazione in background.

## Test

```bash
python -m unittest discover -s tests -v
```
