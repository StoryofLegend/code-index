# Spike — Tool MCP per Analisi Statica con Enrichment AI

## Obiettivo

Implementare un tool MCP `run_static_analysis` integrato nel backend per eseguire scansioni statiche su repository o singoli file e produrre findings strutturati arricchiti da un modello AI.

---

## Architettura

```
Next.js (route.ts)
    │
    │  POST /mcp/tools/run_static_analysis
    ▼
FastAPI (mcp.py)
    │
    ├──► StaticAnalysisPipeline  →  ChromaDB (chunks indicizzati)
    │         │
    │         └── RawFinding[]
    │
    └──► GroqFindingsEnricher  →  Groq LLM (structured_predict)
              │
              └── EnrichedFinding[]
```

Il frontend Next.js non chiama più direttamente `/static-analysis` ma invoca il tool MCP esposto su `/mcp/tools/run_static_analysis`. La pipeline e l'enrichment vivono entrambi nel RAG service Python.

---

## File implementati

| File | Layer | Ruolo |
|---|---|---|
| `codeindex_rag/static_analysis/pipeline.py` | Backend Python | Recupera chunks da ChromaDB, applica regole di pattern matching, restituisce `RawFinding[]` |
| `codeindex_rag/static_analysis/enrichment.py` | Backend Python | Chiama Groq via `structured_predict`, arricchisce ogni finding con `explanation` e `suggested_fix` |
| `codeindex_rag/static_analysis/mcp_server.py` | Backend Python | Server MCP stdio — espone `run_static_analysis` come tool MCP nativo |
| `codeindex_rag/api/routes/mcp.py` | Backend Python | Endpoint FastAPI HTTP che espone lo stesso tool su `/mcp/tools/run_static_analysis` |
| `codeindex_rag/api/routes/static_analysis.py` | Backend Python | Endpoint FastAPI originale `/static-analysis` (mantenuto per compatibilità) |
| `app/src/lib/server/mcp-static-analysis.ts` | Frontend Next.js | Client HTTP che chiama l'endpoint MCP e normalizza snake_case → camelCase |
| `app/src/lib/server/chat-request.ts` | Frontend Next.js | Schema Zod per validare il body della richiesta chat, incluso il campo `staticAnalysis` |
| `app/src/app/api/repos/[id]/chat/route.ts` | Frontend Next.js | Route handler — intercetta le richieste di analisi statica e le inoltra al tool MCP |

---

## Contratto del tool MCP

### Input

```json
{
  "repo_id": "string",
  "target": "repo" | "file",
  "file_path": "string (obbligatorio se target='file')"
}
```

### Output — findings trovati

```json
{
  "findings": [
    {
      "severity": "critical" | "high" | "medium" | "low",
      "category": "security" | "maintainability" | ...,
      "file_path": "src/example.py",
      "line": 42,
      "description": "Uso di eval() pericoloso",
      "explanation": "...",
      "suggested_fix": "..."
    }
  ],
  "summary": "Trovati 3 findings (1 critical, 1 high) su 5 file.",
  "analyzed_files": 5,
  "analyzed_lines": 320
}
```

### Output — nessuna anomalia

```json
{
  "findings": [],
  "summary": "Nessuna anomalia rilevata. Analizzati 5 file.",
  "analyzed_files": 5,
  "analyzed_lines": 320
}
```

### Errori

| Codice | HTTP | Causa |
|---|---|---|
| `file_path_required_for_file_target` | 422 | `target='file'` senza `file_path` |
| `repository_not_indexed` | 404 | Repo non presente in ChromaDB |
| `pipeline_error` | 502 | Errore interno durante l'analisi |
| `enrichment_error` | 502 | Errore durante la chiamata al modello AI |

---

## Pipeline Python — dettaglio

### `StaticAnalysisPipeline`

Recupera i chunks del repository da ChromaDB e applica regole di pattern matching sul testo sorgente.

Regole implementate nello spike:

| Pattern | Severity | Category |
|---|---|---|
| `TODO` | medium | maintainability |
| `password` | high | security |
| `eval(` | critical | security |

Per target `file`, filtra i chunks tramite metadata `file_path`. Per target `repo`, recupera tutti i chunks della collection.

Se la collection non esiste (repo non indicizzato), lancia `RepositoryNotIndexedError` che viene mappata su HTTP 404.

### `GroqFindingsEnricher`

Chiama il modello Groq tramite `llama_index` con `structured_predict`, forzando l'output su `EnrichedFindingList` (Pydantic). Il prompt è in italiano e richiede al modello:

- `explanation` — spiegazione del problema in max 3 frasi
- `suggested_fix` — suggerimento pratico in max 3 frasi

Supporta fallback su un secondo modello tramite `RAG_SUMMARY_FALLBACK_MODEL`.

Variabili d'ambiente rilevanti:

```
GROQ_API_KEY
RAG_SUMMARY_MODEL          # default: llama-3.3-70b-versatile
RAG_SUMMARY_FALLBACK_MODEL # opzionale
```

---

## Integrazione Next.js — dettaglio

Il `route.ts` intercetta le richieste con `staticAnalysis` nel body prima del normale flusso chat:

```
POST /api/repos/[id]/chat
Body: { messages: [...], staticAnalysis: { target: "repo" } }
    │
    ├── validateStaticAnalysisRequest()   ← validazione locale
    ├── requireReadyRepository()          ← verifica repo status
    └── callMcpStaticAnalysis()           ← chiamata al tool MCP
            │
            └── Response.json(result, { status: 200 })
```

Il client `mcp-static-analysis.ts` normalizza la risposta dal backend (snake_case) nel formato TypeScript (camelCase) atteso dai componenti frontend.

---

## Criteri di completamento

| # | Criterio | Stato |
|---|---|---|
| 1 | Il backend invoca il tool MCP `run_static_analysis` per richieste di analisi valide | Ok |
| 2 | Con `target='repo'` analizza l'intero repository indicizzato | Ok |
| 3 | Con `target='file'` analizza solo il file indicato da `filePath` | Ok |
| 4 | I findings contengono severity, categoria, filePath, linea e descrizione | Ok |
| 5 | I findings vengono arricchiti dal modello AI con explanation e suggested_fix | Ok |
| 6 | L'enrichment mantiene i riferimenti originali (file, riga, severity, categoria) | Ok |
| 7 | Nessuna anomalia → risposta positiva con summary degli elementi analizzati | Ok |
| 8 | Errori durante l'analisi → risposta gestibile dal frontend con codice comprensibile | Ok |
| 9 | Richieste invalide rifiutate con validazione coerente | Ok |

---

## Limitazioni dello spike e note per la produzione

**Pattern matching semplificato.** Le regole in `pipeline.py` sono basate su confronto testuale (`in source.lower()`). In produzione andrebbero sostituite con tool specializzati come `semgrep` o `ast-grep` che operano sull'AST e producono findings molto più precisi con meno falsi positivi.

**Duplicazione pipeline/enrichment.** La logica di `mcp.py` e `static_analysis.py` è quasi identica. Prima di andare in produzione va estratta in un service layer condiviso.

**Nessuna paginazione sui findings.** Su repository grandi il numero di findings può essere elevato. Valutare paginazione o un limite massimo di findings per risposta.

**Enrichment sincrono e bloccante.** La chiamata a Groq è sincrona. Su grandi volumi di findings può causare timeout. In produzione considerare elaborazione asincrona (task queue) con polling dal frontend.

**`mcp_server.py` non usato in produzione.** Il server MCP stdio è presente ma il flusso reale passa dall'endpoint HTTP FastAPI. Il server stdio è utile per integrazioni dirette con client MCP (es. Claude Desktop) ma per il backend Next.js l'endpoint HTTP è sufficiente.
