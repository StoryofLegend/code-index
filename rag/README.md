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
python -m uvicorn main:app --reload --env-file .env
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

### Live integration test

Per verificare la pipeline reale con un repository GitHub pubblico e Groq, e disponibile un test opzionale che:

- clona davvero il repository;
- genera il summary con Groq;
- invia i webhook HTTP a un receiver locale di test;
- verifica il flusso fino a un `embedding` placeholder, con il `summary` consegnato via webhook.

Esempio:

```bash
set CODEINDEX_RUN_LIVE_INTEGRATION=1
set GROQ_API_KEY=<your-key>
set CODEINDEX_LIVE_REPO_URL=https://github.com/espinielli/shellbeats
python -m unittest tests.test_live_shellbeats_integration -v
```

Il test resta `skipped` di default, cosi non rende fragile la suite standard.
