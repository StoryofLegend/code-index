# RAG Service

Servizio FastAPI che espone gli endpoint di orchestrazione per la pipeline di indicizzazione.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Avvio locale

Richiede ChromaDB in esecuzione su `localhost:8001` (vedi [README principale](../README.md#avvio-locale-stack-completo)).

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
    unit/
    int/
    e2e/
```

Il servizio espone `POST /index`, che accetta il payload definito in [docs/api-contracts.md](../docs/api-contracts.md) e mette in coda il job di indicizzazione in background.

## Limiti operativi

La pipeline applica limiti configurabili per evitare che una repository consumi risorse eccessive o lasci dati parziali nel vector database. I limiti si configurano nel file `.env` del servizio RAG.

| Variabile                        |     Default | Comportamento                                                                               |
| -------------------------------- | ----------: | ------------------------------------------------------------------------------------------- |
| `RAG_INDEX_MAX_REPOSITORY_BYTES` | `536870912` | Dimensione massima della directory clonata, inclusi file non indicizzabili.                 |
| `RAG_INDEX_MAX_INDEXABLE_FILES`  |      `5000` | Numero massimo di file candidati all'indicizzazione dopo i filtri su estensioni e cartelle. |
| `RAG_INDEX_MAX_INDEXABLE_BYTES`  | `104857600` | Dimensione massima complessiva dei file indicizzabili.                                      |
| `RAG_INDEX_TIMEOUT_SECONDS`      |      `1800` | Durata massima del job di indicizzazione.                                                   |

Quando un limite viene superato, il job passa a stato `error` tramite webhook e l'utente vede un messaggio controllato, ad esempio `Repository troppo grande per essere indicizzata.`. I dettagli tecnici del blocco vengono scritti nei log con `job_id`, `repo_id`, limite e valore misurato.

Il timeout viene applicato alle fasi lunghe della pipeline (`clone`, scan dei file, summary, chunking ed embedding) eseguendole entro la deadline configurata. In produzione il job viene anche supervisionato in un processo separato: se il limite viene superato, il processo di indicizzazione viene terminato e viene inviato l'errore `Timeout raggiunto. Il repository è troppo grande per essere elaborato.`.

Gli embedding vengono scritti in una collection temporanea ChromaDB e promossi alla collection finale solo al completamento della fase. Se il job fallisce o va in timeout durante l'embedding, la collection temporanea viene eliminata e la collection finale resta coerente.

## Test

I test sono separati per livello:

- `tests/unit/`: logica isolata, senza rete o servizi esterni.
- `tests/int/`: endpoint FastAPI e pipeline locale con fixture deterministiche.
- `tests/e2e/`: smoke test live opzionali.

```bash
python -m pip install -r requirements.txt -r requirements-dev.txt
pytest --cov
```

`pytest --cov` genera:

- `htmlcov/index.html` per consultare il report HTML in locale o dagli artefatti GitLab.
- `coverage.xml` in formato Cobertura per la pipeline GitLab.

La soglia minima e pari all'80%. La configurazione si trova in `.coveragerc`
e `pytest.ini`; sono esclusi dal gate i moduli adapter verso servizi esterni
o aree non deterministiche non coperte dalla suite standard, come LLM runtime,
static analysis MCP e job runner.

La suite include anche test di integrazione deterministici per la pipeline di
indicizzazione backend. Questi test costruiscono una repository Git locale,
la caricano in un workspace isolato tramite un provider basato su
`GitPythonProvider`, generano il contesto summary, producono chunk, scrivono su
una istanza ChromaDB temporanea e catturano i webhook HTTP locali. Non
richiedono rete, `GROQ_API_KEY` o servizi esterni.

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
python -m unittest discover -s tests/e2e -t . -p "test_*.py" -v
```

Il test resta `skipped` di default, cosi non rende fragile la suite standard.
