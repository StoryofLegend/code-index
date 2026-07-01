# API Contracts — CodeIndex

Specifica degli endpoint, protocolli e payload per la comunicazione tra i servizi di CodeIndex.

Per la visione d'insieme dei protocolli usati vedere la [sezione 4 dello spike architetturale](./spikes/architettura-e-ux.md).

---

## Indice

- [1. Browser → Next.js](#1-browser--nextjs)
  - [POST /api/repos — Avvia indicizzazione](#post-apirepos--avvia-indicizzazione)
  - [GET /api/repos/[id]/progress — Progresso SSE](#get-apireposidprogress--progresso-sse)
  - [POST /api/repos/[id]/chat — Messaggio chat](#post-apireposidchat--messaggio-chat)
- [2. Next.js → RAG Service](#2-nextjs--rag-service)
  - [POST /index — Avvia job di indicizzazione](#post-index--avvia-job-di-indicizzazione)
  - [POST /chat — Query chat con retrieval](#post-chat--query-chat-con-retrieval)
- [3. RAG Service → Next.js (Webhook)](#3-rag-service--nextjs-webhook)
  - [POST /api/internal/webhook — Aggiornamento stato](#post-apiinternalwebhook--aggiornamento-stato)

---

## 1. Browser → Next.js

### POST /api/repos — Avvia indicizzazione

Chiamata effettuata dalla homepage quando l'utente invia un URL Git. Next.js controlla la deduplication, aggiorna `users` se la repo esiste già, oppure crea il documento e avvia il job sul RAG service.

**Request**

```http
POST /api/repos
Content-Type: application/json
```

```json
{
  "url": "https://github.com/owner/repo-name"
}
```

**Response — 201 Created** (repo nuova, indicizzazione avviata)

```json
{
  "id": "payload_repo_id",
  "owner": "owner",
  "name": "repo-name",
  "status": "pending",
  "indexRunId": "uuid-run-attiva"
}
```

**Response — 200 OK** (repo già esistente)

```json
{
  "id": "payload_repo_id",
  "owner": "owner",
  "name": "repo-name",
  "status": "ready"
}
```

Quando c’è una run di indicizzazione attiva, la risposta può includere `indexRunId` (stesso significato del 201).

**Response — 400 Bad Request** (URL non valido, repository non pubblica o limite superato)

```json
{
  "error": "invalid_url" | "repository_not_found" | "repository_private" | "repository_limit_exceeded" | "repository_size_limit_exceeded"
}
```

**Note**

- Il redirect alla pagina `/repos/[id]` avviene lato client in base allo `status` ricevuto.
- La validazione dell'URL e la verifica di accessibilità pubblica avvengono prima di scrivere su Payload (vedi `gitValidation.ts`).
- Next.js blocca l'avvio prima di creare/aggiornare la repository quando l'utente ha raggiunto `INDEX_MAX_REPOSITORIES_PER_USER` o quando la dimensione dichiarata da GitHub/GitLab supera `INDEX_MAX_REPOSITORY_SIZE_KB`.
- I default sono `INDEX_MAX_REPOSITORIES_PER_USER=10` e `INDEX_MAX_REPOSITORY_SIZE_KB=524288` (512 MiB). Se la dimensione non è disponibile dal provider Git, il controllo preventivo lato app non blocca e resta valido il controllo lato RAG.
- In caso di repo già esistente, Next.js aggiunge sempre l'utente corrente a `users` se non presente.
- In caso di repo già esistente con `status = ready`, Next.js non rilancia l'indicizzazione.
- Se la repo non è `ready` ma c’è ancora una run **valida** (entro lease e `INDEX_MAX_DURATION_MS`, con heartbeat sui webhook), un altro utente che sottomette lo stesso URL **si aggancia** alla stessa run: nessun reset e nessun nuovo `POST /index`.
- Se la run è **stale** (lease scaduta o superato il tempo massimo) o `status` è `error`, Next.js avvia una nuova run (`pending`, nuovo `indexRunId`) e rilancia `POST /index`.
- `INDEX_MAX_DURATION_MS` (default 30 minuti) e `INDEX_LEASE_MS` (default 2 minuti, rinnovato a ogni webhook) configurano rispettivamente il limite per run bloccate e l’orizzonte di lease.

---

### GET /api/repos/[id]/progress — Progresso SSE

Stream SSE a cui il browser si connette durante l'indicizzazione. Next.js legge lo stato da Payload e invia un evento ad ogni transizione di stato (aggiornata dal webhook del RAG service). Alla riconnessione il client riceve subito lo stato corrente.

**Request**

```http
GET /api/repos/:id/progress
Accept: text/event-stream
```

**Formato degli eventi SSE**

Ogni evento è di tipo `status`:

```
event: status
data: {"status": "pending", "progress": 0}

event: status
data: {"status": "cloning", "progress": 0}

event: status
data: {"status": "summarizing", "progress": 0, "commitId": "a1b2c3d4"}

event: status
data: {"status": "embedding", "progress": 47}

event: status
data: {"status": "ready", "progress": 100}
```

In caso di errore:

```
event: status
data: {"status": "error", "errorMessage": "Clone failed: repository not found"}
```

**Note**

- Il campo `progress` (0–100) è significativo solo durante la fase `embedding`.
- `commitId` viene incluso a partire dalla fase `summarizing` (popolato dal RAG service via webhook).
- La connessione SSE può essere chiusa dal client quando riceve `status: ready` o `status: error`.

---

### POST /api/repos/[id]/chat — Messaggio chat

Endpoint compatibile con Vercel AI SDK (`useChat` lato client). Next.js riceve il messaggio, valida utente/repository/sessione, inoltra la query al RAG service e restituisce al browser uno stream nel formato data-stream atteso dal client.

**Request**

```http
POST /api/repos/:id/chat
Content-Type: application/json
```

```json
{
  "messages": [
    { "role": "user", "content": "Come funziona l'autenticazione?" }
  ],
  "sessionId": "chat_session_id"
}
```

> `sessionId` è opzionale alla prima chiamata; se assente, Next.js ottiene o crea l’unica `ChatSession` per la coppia `(utente, repository)` su Payload (comportamento **get-or-create** in MVP) e restituisce l’id nella risposta (header `x-chat-session-id` e/o metadati stream, da persistere lato client per i turni successivi quando saranno supportate più sessioni).

**Response — 200 OK**

Stream in formato Vercel AI SDK data-stream. La risposta include l'header:

```http
x-chat-session-id: chat_session_id
```

Next.js salva la coppia `user` + `assistant` completa nella `ChatSession` solo dopo una risposta RAG completata con successo. Il messaggio `assistant` viene persistito con i `sources` ricevuti dal RAG service.

**Errori**

```json
{ "error": "invalid_question", "message": "La domanda non può essere vuota." }
```

Codici principali:

- `400 invalid_body | invalid_repo_id | invalid_question`
- `401 unauthorized`
- `403 repository_not_interrogatable`
- `404 not_found | chat_session_not_found | no_relevant_context`
- `502 rag_service_error | llm_error | empty_rag_response`
- `503 rag_service_not_configured | vector_store_error`
- `504 rag_service_timeout | llm_timeout`

**Note**

- L'autenticazione dell'utente è gestita da Payload; richieste non autenticate ricevono `401`.
- In **MVP** esiste al più una `ChatSession` per `(user, repo)`; la creazione è in pratica **get-or-create** (vedi nota su `sessionId` sopra). Con il supporto a più chat per repository, la stessa API potrà creare sessioni aggiuntive quando `sessionId` è assente o non noto.

---

## 2. Next.js → RAG Service

### POST /index — Avvia job di indicizzazione

Chiamata fire-and-forget. Il RAG service risponde immediatamente con `202 Accepted` e processa il job in modo asincrono, notificando i progressi tramite webhook.

**Request**

```http
POST http://rag-service/index
Content-Type: application/json
```

```json
{
  "repo_id": "payload_repo_id",
  "git_url": "https://github.com/owner/repo-name",
  "webhook_url": "https://<nextjs-host>/api/internal/webhook",
  "webhook_secret": "<shared_secret>",
  "index_run_id": "uuid-allineato-a-repositories.indexRunId"
}
```

`index_run_id` è l’id della run lato app (stesso valore del campo `indexRunId` su Payload); il RAG lo ripete in ogni webhook per correlazione.

**Response — 202 Accepted**

```json
{
  "job_id": "uuid-del-job"
}
```

**Response — 422 Unprocessable Entity** (URL non clonabile)

```json
{
  "error": "invalid_git_url"
}
```

**Note**

- `webhook_secret` è una stringa condivisa (variabile d'ambiente) usata dal RAG service per firmare le chiamate webhook e da Next.js per verificarle.
- La transizione a `cloning` avviene quando il RAG notifica l’inizio lavori tramite webhook.
- Il RAG service applica ulteriori limiti operativi configurabili: `RAG_INDEX_MAX_REPOSITORY_BYTES`, `RAG_INDEX_MAX_INDEXABLE_FILES`, `RAG_INDEX_MAX_INDEXABLE_BYTES` e `RAG_INDEX_TIMEOUT_SECONDS`.
- Se un limite RAG viene superato o il timeout scade, il job invia un webhook `error` con messaggio utente comprensibile e registra nei log i dettagli tecnici del blocco.
- Il timeout RAG interrompe le fasi bloccanti entro la deadline configurata; in produzione il processo worker del job viene terminato se resta oltre il limite.
- Gli embedding vengono scritti prima in una collection temporanea ChromaDB e promossi alla collection finale solo al completamento della fase, evitando dati parziali incoerenti in caso di errore o timeout.

---

### POST /chat — Query chat con retrieval

Next.js inoltra la query al RAG service, che effettua il retrieval su ChromaDB, chiama l'LLM e restituisce la risposta in streaming SSE.

**Request**

```http
POST http://rag-service/chat
Content-Type: application/json
```

```json
{
  "repo_id": "payload_repo_id",
  "messages": [{ "role": "user", "content": "Come funziona l'autenticazione?" }]
}
```

**Response — 200 OK**

Stream SSE token per token. Al termine dello stream viene inviato un evento finale con i metadati delle fonti usate:

```
event: token
data: "L'autenticazione"

event: token
data: " è gestita..."

event: sources
data: [
  {"filePath": "src/auth/middleware.ts", "startLine": 12, "endLine": 45},
  {"filePath": "src/auth/session.ts", "startLine": 1, "endLine": 30}
]
```

**Errori**

- `400 invalid_question`: ultimo messaggio utente assente, vuoto o composto solo da spazi.
- `404 no_relevant_context`: nessun chunk rilevante trovato per la repository/domanda.
- `502 llm_error`: errore del provider LLM.
- `503 vector_store_error`: ChromaDB non interrogabile.
- `504 llm_timeout`: timeout del provider LLM.

**Note**

- Il RAG service interroga prima la collection condivisa `code_chunks` filtrando per `repo_id`; durante la transizione prova anche la collection legacy `repo_<id>` se la primaria non produce risultati.
- Next.js legge l'evento `sources` per salvarli nel messaggio `assistant` della `ChatSession`.

---

## 3. RAG Service → Next.js (Webhook)

### POST /api/internal/webhook — Aggiornamento stato

Il RAG service chiama questo endpoint ad ogni transizione di fase durante l'indicizzazione. Next.js aggiorna il documento `Repositories` su Payload; i client SSE connessi ricevono il nuovo stato al polling successivo.

**Request**

```http
POST /api/internal/webhook
Content-Type: application/json
X-Webhook-Secret: <shared_secret>
```

**Payload base** (tutte le fasi)

`index_run_id` deve corrispondere a `repositories.indexRunId` se il campo è valorizzato; in caso contrario l’update viene ignorato (risposta `200` con `{ "ok": true, "ignored": true }`).

```json
{
  "repo_id": "payload_repo_id",
  "index_run_id": "uuid-stesso-di-index",
  "status": "cloning | summarizing | embedding | ready | error",
  "progress": 0
}
```

Se il documento **non** ha `indexRunId` (dati pre-migrazione), le notifiche senza `index_run_id` vengono ancora applicate.

**Campi aggiuntivi per fase `summarizing`**

Inviato quando il clone è _completato_ e la generazione del resoconto sta iniziando. Il `commit_id` (SHA HEAD) è già noto in questo momento.

```json
{
  "repo_id": "payload_repo_id",
  "status": "summarizing",
  "progress": 0,
  "commit_id": "a1b2c3d4e5f6..."
}
```

**Campi aggiuntivi per fase `embedding`**

Inviato quando la fase di summarizing è _completata_ e l'embedding sta iniziando. È in questo momento che `summary` è disponibile — Next.js lo persiste su Payload e il resoconto diventa visibile all'utente (reveal progressivo) senza attendere il completamento degli embedding.

```json
{
  "repo_id": "payload_repo_id",
  "status": "embedding",
  "progress": 0,
  "summary": {
    "description": "...",
    "languages": ["TypeScript", "Python"],
    "entryPoints": ["src/index.ts"],
    "keyDependencies": ["express", "prisma"],
    "architecture": "...",
    "folderStructure": "..."
  }
}
```

Gli aggiornamenti successivi durante la fase di embedding non includono `summary`, solo `progress`:

```json
{
  "repo_id": "payload_repo_id",
  "status": "embedding",
  "progress": 47
}
```

**Campi aggiuntivi per fase `error`**

```json
{
  "repo_id": "payload_repo_id",
  "status": "error",
  "progress": 0,
  "error_message": "Clone failed: authentication required"
}
```

Esempi di messaggi controllati per limiti e timeout:

```json
{
  "repo_id": "payload_repo_id",
  "status": "error",
  "progress": 0,
  "error_message": "Repository troppo grande per essere indicizzata."
}
```

```json
{
  "repo_id": "payload_repo_id",
  "status": "error",
  "progress": 0,
  "error_message": "Timeout raggiunto. Il repository è troppo grande per essere elaborato."
}
```

**Response — 200 OK**

```json
{ "ok": true }
```

Se `index_run_id` non è valido per la run corrente, il corpo è `{ "ok": true, "ignored": true }` e lo stato in Payload resta invariato.

**Response — 401 Unauthorized** (secret mancante o errato)

```json
{ "error": "unauthorized" }
```

**Note**

- Agli eventi non terminali, Next.js aggiorna `lastIndexHeartbeatAt` e ricalcola `indexLeaseUntil` (now + `INDEX_LEASE_MS`). Su `ready` o `error` azzera i campi di run attiva (`indexRunId`, `indexStartedAt`, `indexLeaseUntil`).
- Il `summary` viene inviato nella fase `embedding` così che il resoconto sia visibile all'utente prima del completamento degli embedding (reveal progressivo).
- `progress` è rilevante solo durante la fase `embedding` (0–100); nelle altre fasi vale `0`.
- Next.js valida `X-Webhook-Secret` prima di applicare qualsiasi aggiornamento.
