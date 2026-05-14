# Spike Architetturale — Architettura di Sistema e Flusso UX

## 1. Obiettivo

Definire l'architettura generale e il flusso utente di **CodeIndex**: un tool che permette di collegare una repository GitHub, la indicizza tramite una pipeline RAG (Retrieval-Augmented Generation), restituisce un resoconto sintetico della codebase e abilita una chat contestuale per approfondimenti.

---

## 2. Flusso UX

### 2.1 Homepage (`/`)

Schermata minimalista. L'unica azione disponibile è incollare un URL GitHub e avviare l'analisi.

All'invio, il sistema controlla se la repository esiste già nel database (deduplication per `owner` + `name` estratti dall'URL):

- **Repo trovata con stato `ready`:** l'utente corrente viene aggiunto al campo `users` della repo (se non già presente) e viene reindirizzato direttamente alla pagina senza re-indicizzare.
- **Repo trovata, indicizzazione ancora in corso (run attiva, lease e tempo massimo ok):** l'utente corrente viene aggiunto a `users` (se non presente) e **non** viene rilanciata l'indicizzazione; si atterra sulla stessa run e sullo stesso `indexRunId` (stato in tempo reale via SSE).
- **Repo trovata con `error` o con run stoppata o scaduta (stale):** l'utente viene aggiunto a `users` se manca, poi viene avviata una **nuova** run (nuovo `indexRunId`, stato `pending`) e un nuovo `POST /index` verso il RAG service.
- **Repo non trovata:** viene creato un nuovo documento su Payload con l'utente corrente in `createdBy` e in `users`, e si avvia il processo di indicizzazione (prima run con lease e scadenze massime lato app).

### 2.2 Pagina Repo (`/repos/[id]`)

È il cuore dell'applicazione. Layout a **due colonne**:

```
┌─────────────────────────┬──────────────────────────┐
│                         │                          │
│   RESOCONTO             │   CHAT                   │
│                         │                          │
│  • Linguaggi usati      │  ┌──────────────────┐   │
│  • Struttura cartelle   │  │ Messaggio utente │   │
│  • Dipendenze chiave    │  └──────────────────┘   │
│  • Descrizione generale │  ┌──────────────────┐   │
│  • Entry point          │  │ Risposta AI      │   │
│  • Pattern architettura │  └──────────────────┘   │
│                         │                          │
│                         │  [Scrivi un messaggio…]  │
└─────────────────────────┴──────────────────────────┘
```

**Durante l'indicizzazione** la chat è sostituita da un progress stepper che mostra le fasi in sequenza:

```
[✓] Repository trovata
[✓] Clonazione completata
[⟳] Analisi del codice in corso...
[ ] Chunking e vettorializzazione
[ ] Pronto
```

**Reveal progressivo:** il resoconto viene mostrato non appena disponibile (pochi secondi dopo la clonazione), senza aspettare il completamento degli embedding.∂

**Domande suggerite:** quando la chat si sblocca, vengono proposte 3–4 domande predefinite per abbassare la frizione iniziale (es. "Come funziona l'autenticazione?", "Qual è l'entry point principale?").

**Citazione delle fonti:** ogni risposta della chat mostra i file sorgente da cui è stata recuperata l'informazione, con riferimento a path e righe.

### 2.3 Lista Repo (`/repos`)

Griglia delle repository associate all'utente corrente (filtrate per `users` contains utente). Per ogni scheda: nome e owner, data di indicizzazione, badge di stato, anteprima di una riga del resoconto. Permette di tornare su lavori precedenti senza re-indicizzare.

---

## 3. Architettura Generale

```mermaid
flowchart TD
    Browser -->|"REST / SSE"| NextApp["Next.js + Payload"]
    NextApp -->|"POST /index"| RAGService["RAG Service (FastAPI)"]
    RAGService -->|"POST /api/internal/webhook"| NextApp
    NextApp -->|"read / write"| PayloadDB["SQLite (Payload)"]
    RAGService -->|clone| GitHosting["Git Hosting (GitHub / GitLab)"]
    RAGService -->|"write embeddings"| ChromaDB["ChromaDB (embedded)"]
    NextApp -->|"POST /api/repos/id/chat"| RAGService
    RAGService -->|"streamText"| LLM["LLM (Kimi K2 via Groq)"]
    RAGService -->|"streaming response"| NextApp
```

### 3.1 Next.js + Payload CMS

**Responsabilità:**

- Servire l'interfaccia utente (App Router, React Server Components)
- Autenticazione e gestione utenti tramite Payload
- Persistenza dello stato dell'indicizzazione e delle sessioni chat su SQLite
- Orchestrazione: mantiene `indexRunId` / lease e timeout (`INDEX_MAX_DURATION_MS`, `INDEX_LEASE_MS`), avvia il job sul RAG service, riceve gli aggiornamenti via webhook e aggiorna il DB; evita doppi enqueue se un secondo utente richiede la stessa repo mentre la run è ancora valida
- Streaming della risposta chat verso il browser tramite SSE (Vercel AI SDK), proxando la risposta ricevuta dal RAG service

**Non fa:** non tocca mai il codice sorgente clonato, non genera embedding, non interagisce con ChromaDB, non chiama l'LLM per la risposta della chat.

### 3.2 RAG Service (FastAPI)

**Responsabilità:**

- Clonazione della repository (`gitpython`, shallow clone `--depth=1`) da GitHub o GitLab
- Lettura dei file chiave per il resoconto (README, manifest delle dipendenze, entry point, directory tree)
- Generazione del resoconto tramite chiamata LLM diretta su un insieme ristretto di file (non richiede embeddings)
- Chunking ibrido: `CodeSplitter` (tree-sitter, AST-based) per i file sorgente; `SemanticSplitter` per README e documentazione markdown
- Generazione degli embedding (`jina-embeddings-v2-base-code`) e scrittura su ChromaDB con i metadata necessari
- Notifica degli step completati a Next.js via webhook REST (incluso `index_run_id` per allineamento alla run su Payload)
- Chat: riceve una query, recupera i chunk più rilevanti filtrati per `repo_id`, genera la risposta tramite LLM e la restituisce in streaming a Next.js

**Non fa:** non gestisce sessioni utente, non scrive su Payload.

### 3.3 SQLite (Payload)

Unica fonte di verità per lo stato applicativo persistente:

- Stato dell'indicizzazione per ogni repo (`pending → cloning → summarizing → embedding → ready | error`)
- Contenuto del resoconto (JSON)
- Storico delle sessioni chat e dei messaggi
- Utenti e autenticazione

### 3.4 ChromaDB

Unica fonte di verità per i dati vettoriali. Non viene acceduto da Next.js direttamente — solo il RAG service vi scrive e vi legge. Ogni chunk è associato a una `repo_id` di Payload per isolare i risultati di retrieval per repository.

---

## 4. Protocolli di Comunicazione

Per la specifica dettagliata di endpoint, payload e formato delle response vedere [docs/api-contracts.md](../api-contracts.md).

| Comunicazione                                | Protocollo                | Note                                                            |
| -------------------------------------------- | ------------------------- | --------------------------------------------------------------- |
| Browser → Next.js (avvia indicizzazione)     | REST POST                 |                                                                 |
| Next.js → Browser (progresso indicizzazione) | SSE                       | Il browser riconnettendosi riprende dallo stato corrente nel DB |
| Next.js → RAG (avvia job)                    | REST POST fire-and-forget | Il RAG processa in modo asincrono                               |
| RAG → Next.js (aggiornamenti stato)          | Webhook REST              | Funziona indipendentemente dallo stato del browser              |
| Browser → Next.js (messaggio chat)           | REST POST                 | Gestito da Vercel AI SDK (`useChat`)                            |
| Next.js → RAG (chat)                         | REST POST                 | Il RAG recupera i chunk, chiama l'LLM e restituisce la risposta |
| RAG → Next.js (risposta chat)                | SSE streaming             | Next.js fa da proxy verso il browser                            |
| Next.js → Browser (risposta chat)            | SSE streaming             | Vercel AI SDK (`streamText`) — token per token                  |

**Nota sul browser chiuso durante l'indicizzazione:** il processo RAG è completamente indipendente dal browser. I webhook aggiornano Payload anche se nessun client è connesso. Alla riapertura del sito, l'utente trova lo stato corrente nel DB e la connessione SSE si reinizializza da lì.

---

## 5. Data Model (Payload Collections)

### 5.1 `Repositories`

| Campo                  | Tipo                  | Note                                                                                    |
| ---------------------- | --------------------- | --------------------------------------------------------------------------------------- |
| `githubUrl`            | text                  | URL completo, usato per deduplication                                                   |
| `owner`                | text                  | Estratto dall'URL (`github.com/{owner}/{name}`)                                         |
| `name`                 | text                  | Estratto dall'URL                                                                       |
| `commitId`             | text                  | SHA del commit HEAD al momento del clone                                                |
| `status`               | enum                  | `pending \| cloning \| summarizing \| embedding \| ready \| error`                      |
| `progress`             | number                | 0–100, per la progress bar nella fase di embedding                                      |
| `summary`              | JSON                  | Resoconto generato dall'LLM: linguaggi, architettura, dipendenze, entry point           |
| `errorMessage`         | text                  | Opzionale, popolato in caso di errore                                                   |
| `indexRunId`           | text                  | Id della run attiva; ripetuto in RAG e webhook; azzerato a fine run (`ready` / `error`) |
| `indexStartedAt`       | date                  | Inizio run corrente                                                                     |
| `indexLeaseUntil`      | date                  | Se `now` supera questa data e la run è ancora in corso, la run è considerata stale      |
| `lastIndexHeartbeatAt` | date                  | Ultimo webhook accettato (rinnova la lease)                                             |
| `indexAttempts`        | number                | Contatore run avviate (creazione o restart dopo errore/stale)                           |
| `createdBy`            | rel → Users           | Chi ha avviato l'indicizzazione                                                         |
| `users`                | rel → Users (hasMany) | Tutti gli utenti che hanno aggiunto questa repo alla propria lista                      |

**Note:**

- `commitId` viene aggiornato dal RAG service quando aggiorna lo status a `summarizing`.
- `users` viene popolato al momento della creazione (con `createdBy`) e ogni volta che un utente arriva su una repo già esistente tramite la homepage: se non è già presente nell'array, viene aggiunto.
- Deduplicazione: niente secondo `POST /index` se l’indicizzazione è già in corso con run valida; nuova run solo con repo `error`, run stale, o (repo nuova) alla creazione.
- La GET `/repos` filtra le repository dove l'utente corrente compare in `users`.

### 5.2 `ChatSessions`

| Campo      | Tipo               | Note                                                              |
| ---------- | ------------------ | ----------------------------------------------------------------- |
| `repo`     | rel → Repositories |                                                                   |
| `user`     | rel → Users        |                                                                   |
| `title`    | text (opzionale)   | Titolo thread (es. da prima domanda); utile con più chat per repo |
| `messages` | array              | Vedi sotto                                                        |

**MVP:** al massimo **una** sessione per coppia `(utente, repository)`; in evoluzione si potranno avere più sessioni per repo mantenendo lo stesso schema (rimuovendo il vincolo di unicità lato applicazione/DB).

Ogni elemento di `messages`:

| Campo     | Tipo  | Note                                                                 |
| --------- | ----- | -------------------------------------------------------------------- |
| `role`    | enum  | `user` \| `assistant`                                                |
| `content` | text  |                                                                      |
| `sources` | array | `{ filePath, startLine, endLine }` — solo per i messaggi `assistant` |

---

## 6. Struttura degli Embedding (ChromaDB)

Ogni chunk salvato nel vector store porta con sé i metadata necessari per il retrieval e la citazione delle fonti:

```python
{
  "id": "uuid-univoco-del-chunk",
  "embedding": [...],
  "document": "...testo del chunk...",
  "metadata": {
    "repo_id": "payload_id_della_repo",
    "file_path": "src/auth/middleware.ts",
    "language": "typescript",
    "chunk_type": "function",   # function | class | module | comment
    "start_line": 45,
    "end_line": 78
  }
}
```

Ad ogni query di retrieval il filtro `repo_id` garantisce l'isolamento tra repository diverse all'interno di una singola collection ChromaDB:

```python
collection.query(
    query_embeddings=[embedding_della_domanda],
    where={"repo_id": "payload_id_della_repo"},
    n_results=5
)
```

---

## 7. Tecnologie Proposte

| Tecnologia                                 | Ruolo                                 | Motivazione                                                                                                                                            |
| ------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Vercel AI SDK** (`ai`, `@ai-sdk/openai`) | Comunicazione chat frontend ↔ backend | `useChat` gestisce stato messaggi e SSE lato client; `streamText` gestisce lo streaming verso il browser lato server — zero boilerplate                |
| **ChromaDB** (embedded)                    | Vector store                          | In-process, nessuna infrastruttura aggiuntiva per MVP, persistenza automatica su disco, API Python semplice                                            |
| **LlamaIndex**                             | Chunking e pipeline RAG               | `CodeSplitter` (tree-sitter) per sorgenti, `SemanticSplitter` per README/markdown; integrazione nativa con ChromaDB                                    |
| **GitPython**                              | Clonazione repository                 | Già scelto nello [spike precedente](./analisi-librerie-git.md) per velocità di integrazione nell'MVP; supporta GitHub e GitLab                         |
| **jina-embeddings-v2-base-code**           | Modello di embedding                  | Specializzato su codice e documentazione tecnica; ottimo compromesso qualità/costo operativo su CPU. Vedi [spike chunking](./analisi-chunking-data.md) |
| **Kimi K2-Instruct-0905** (Groq API)       | LLM per resoconto e chat              | Performance top su coding e knowledge generalista; fallback GPT-OSS 120B. Vedi [spike LLM](./selezione-llm-vectordb.md)                                |
| **FastAPI + uvicorn**                      | RAG Service                           | Async nativo, perfetto per job di indicizzazione potenzialmente lunghi                                                                                 |

---

## Riferimenti

- [Vercel AI SDK — Documentazione ufficiale](https://sdk.vercel.ai/docs)
- [ChromaDB — Documentazione ufficiale](https://docs.trychroma.com/)
- [LLamaindex — Code Splitter](https://developers.llamaindex.ai/python/cloud/)
- [FastAPI — Documentazione ufficiale](https://fastapi.tiangolo.com/)
- [Spike precedente: Analisi librerie Git](./analisi-librerie-git.md)
