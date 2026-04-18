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
  "status": "pending"
}
```

**Response — 200 OK** (repo già `ready`, utente aggiunto a `users`)

```json
{
  "id": "payload_repo_id",
  "owner": "owner",
  "name": "repo-name",
  "status": "ready"
}
```

**Response — 400 Bad Request** (URL non valido o repository non pubblica)

```json
{
  "error": "invalid_url" | "repository_not_found" | "repository_private"
}
```

**Note**
- Il redirect alla pagina `/repos/[id]` avviene lato client in base allo `status` ricevuto.
- La validazione dell'URL e la verifica di accessibilità pubblica avvengono prima di scrivere su Payload (vedi `gitValidation.ts`).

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

Endpoint gestito da Vercel AI SDK (`useChat` lato client, `streamText` lato server). Next.js riceve il messaggio, lo inoltra al RAG service e fa da proxy dello streaming verso il browser.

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

> `sessionId` è opzionale alla prima chiamata; se assente, Next.js crea una nuova `ChatSession` su Payload e restituisce l'id nella risposta (da persistere lato client per i turni successivi).

**Response**

Stream SSE in formato Vercel AI SDK (token per token). Next.js salva il messaggio `assistant` completo (con i `sources` ricevuti dal RAG service) nella `ChatSession` al termine dello stream.

**Note**
- L'autenticazione dell'utente è gestita da Payload; richieste non autenticate ricevono `401`.
- La `ChatSession` viene creata con `repo` e `user` se non esiste già.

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
  "webhook_secret": "<shared_secret>"
}
```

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
- Next.js non aspetta il completamento: aggiorna subito lo stato della repo su Payload a `cloning`.

---

### POST /chat — Query chat con retrieval

Next.js inoltra la query al RAG service, che effettua il retrieval su ChromaDB, chiama l'LLM e restituisce la risposta in streaming.

**Request**

```http
POST http://rag-service/chat
Content-Type: application/json
```

```json
{
  "repo_id": "payload_repo_id",
  "messages": [
    { "role": "user", "content": "Come funziona l'autenticazione?" }
  ]
}
```

**Response**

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

**Note**
- Il RAG service filtra i chunk per `repo_id` su ChromaDB prima del retrieval.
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

```json
{
  "repo_id": "payload_repo_id",
  "status": "cloning | summarizing | embedding | ready | error",
  "progress": 0
}
```

**Campi aggiuntivi per fase `summarizing`**

Inviato quando il clone è *completato* e la generazione del resoconto sta iniziando. Il `commit_id` (SHA HEAD) è già noto in questo momento.

```json
{
  "repo_id": "payload_repo_id",
  "status": "summarizing",
  "progress": 0,
  "commit_id": "a1b2c3d4e5f6..."
}
```

**Campi aggiuntivi per fase `embedding`**

Inviato quando la fase di summarizing è *completata* e l'embedding sta iniziando. È in questo momento che `summary` è disponibile — Next.js lo persiste su Payload e il resoconto diventa visibile all'utente (reveal progressivo) senza attendere il completamento degli embedding.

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

**Response — 200 OK**

```json
{ "ok": true }
```

**Response — 401 Unauthorized** (secret mancante o errato)

```json
{ "error": "unauthorized" }
```

**Note**
- Il `summary` viene inviato nella fase `summarizing` così che il resoconto sia visibile all'utente prima del completamento degli embedding (reveal progressivo).
- `progress` è rilevante solo durante la fase `embedding` (0–100); nelle altre fasi vale `0`.
- Next.js valida `X-Webhook-Secret` prima di applicare qualsiasi aggiornamento.
