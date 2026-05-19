# Spike Tecnico - Analisi Statica con Enrichment AI

## Indice

- [1. Obiettivo](#1-obiettivo)
- [2. Domanda dello Spike](#2-domanda-dello-spike)
- [3. Vincoli e Contesto](#3-vincoli-e-contesto)
- [4. Approcci Valutati](#4-approcci-valutati)
- [5. Architettura Implementata](#5-architettura-implementata)
- [6. Decisioni Prese e Motivazioni](#6-decisioni-prese-e-motivazioni)
- [7. Criteri di Completamento — Verifica](#7-criteri-di-completamento--verifica)
- [8. Limiti e Debito Tecnico](#8-limiti-e-debito-tecnico)
- [9. Conclusione](#9-conclusione)
- [10. User Story Suggerita per il Seguito](#10-user-story-suggerita-per-il-seguito)
- [Riferimenti](#riferimenti)

---

## 1. Obiettivo

Verificare la fattibilità di un tool dedicato all'analisi statica del codice, integrato nel backend esistente di CodeIndex, che produca findings strutturati arricchiti da un modello AI con spiegazioni comprensibili e suggerimenti di fix.

L'obiettivo non è costruire un sistema di analisi statica completo e production-ready, ma dimostrare che il flusso end-to-end — dalla ricezione della richiesta alla restituzione dei findings arricchiti — è realizzabile sull'architettura attuale senza introdurre nuove dipendenze infrastrutturali significative.

---

## 2. Domanda dello Spike

> **Era possibile aggiungere un tool di analisi statica con enrichment AI al sistema CodeIndex, riutilizzando l'infrastruttura esistente (ChromaDB, Groq, FastAPI, Next.js) senza rompere il flusso chat già funzionante?**

**Risposta: Sì. L'approccio è validato.**

---

## 3. Vincoli e Contesto

### Vincoli funzionali dichiarati

- Supporto ai target `"repo"` (analisi sull'intero repository indicizzato) e `"file"` (analisi su singolo file tramite `filePath` valido).
- Validazione del `filePath` per analisi mirate: richieste `target: "file"` senza `filePath` devono essere rifiutate.
- Formato findings consistente e serializzabile contenente almeno: severità, categoria, `filePath`, linea e descrizione tecnica.
- Gestione errori compatibile con il frontend chat esistente.

### Vincoli architetturali rilevati durante lo spike

- **Nessuna API key AI disponibile nel backend Next.js**: il layer Next.js non ha accesso a credenziali di modelli AI. Tutte le chiamate AI devono transitare dal RAG service Python, dove `GROQ_API_KEY` è già configurata.
- **ChromaDB già popolato**: i chunk indicizzati risiedono in ChromaDB con metadati strutturati (`file_path`, `start_line`, `end_line`, `language`). È il punto di accesso naturale per recuperare i sorgenti da analizzare.
- **Flusso chat già funzionante**: le modifiche al `chat/route.ts` non devono alterare il comportamento della chat normale, che usa ancora uno stub (`MockLanguageModelV1`) in attesa dell'integrazione RAG reale.

---

## 4. Approcci Valutati

### 4.1 Enrichment nel backend Next.js tramite Anthropic SDK

**Descrizione:** il RAG service restituisce i raw findings, il backend Next.js li arricchisce chiamando direttamente l'API Anthropic.

**Punti di forza:** separazione netta delle responsabilità; il RAG fa solo analisi, Next.js fa solo enrichment.

**Punti di debolezza:** richiede `ANTHROPIC_API_KEY` nel backend Next.js, che non è presente nell'infrastruttura attuale; introduce una nuova dipendenza esterna non prevista.

**Esito: scartato** per incompatibilità con i vincoli infrastrutturali reali del progetto.

---

### 4.2 Enrichment nel RAG service tramite Groq già configurato

**Descrizione:** il RAG service gestisce l'intero ciclo — recupera i chunk da ChromaDB, esegue l'analisi statica, arricchisce i findings con il modello Groq già in uso per la summary generation, restituisce il risultato completo al backend Next.js.

**Punti di forza:** riutilizza `GROQ_API_KEY` e `LlamaIndexGroqSummaryGenerator` già presenti; nessuna nuova credenziale o dipendenza infrastrutturale; il backend Next.js rimane un semplice coordinatore HTTP; pattern identico a `summary_generation.py` già validato in produzione.

**Punti di debolezza:** il RAG service diventa responsabile sia dell'analisi sia dell'enrichment AI, aumentando il suo perimetro di responsabilità; latenza dell'endpoint più alta per la chiamata Groq sincrona.

**Esito: adottato.**

---

### 4.3 MCP server dedicato (protocollo Anthropic MCP)

**Descrizione:** implementare un server MCP formale secondo il protocollo Model Context Protocol di Anthropic, esposto come tool invocabile dal modello AI.

**Punti di forza:** architettura più aderente alla terminologia dello spike; separazione esplicita del tool.

**Punti di debolezza:** introduce complessità infrastrutturale significativa (server MCP separato, configurazione del protocollo); per lo scopo dello spike — validare il flusso funzionale — è sovradimensionato rispetto al valore aggiunto.

**Esito: scartato per questo spike.** Il termine "tool MCP" nello spike è stato interpretato come "tool AI-invocabile" in senso funzionale, non come implementazione del protocollo MCP di Anthropic. Se il team intende MCP in senso stretto, è un delta da affrontare in una user story successiva.

---

## 5. Architettura Implementata

Il flusso end-to-end implementato è il seguente:

```
Browser
  │  POST /api/repos/[id]/chat
  │  { messages, staticAnalysis: { target, filePath? } }
  ▼
Next.js — chat/route.ts
  │  1. Validazione Zod del body (chatPostBodySchema esteso)
  │  2. Validazione semantica: target "file" richiede filePath
  │  3. Verifica repo in stato "ready"
  │  4. Branch: staticAnalysis presente → chiama RAG service
  ▼
RAG Service — POST /static-analysis
  │  5. StaticAnalysisPipeline.run()
  │     ├── target "repo": recupera tutti i chunk del repo da ChromaDB
  │     └── target "file": recupera chunk filtrati per file_path
  │  6. Analisi statica sui chunk (pattern matching sul testo)
  │  7. GroqFindingsEnricher.enrich()
  │     └── structured_predict su EnrichedFindingList via Groq
  │  8. Restituisce StaticAnalysisResponse con findings arricchiti + summary
  ▼
Next.js — static-analysis.ts
  │  9. Normalizzazione snake_case → camelCase
  │  10. Response.json(result, { status: 200 })
  ▼
Browser
```

### File prodotti

**RAG service (Python):**

| File | Descrizione |
|---|---|
| `rag/src/codeindex_rag/static_analysis/pipeline.py` | Recupero chunk da ChromaDB e analisi statica |
| `rag/src/codeindex_rag/static_analysis/enrichment.py` | Enrichment AI via Groq con `structured_predict` |
| `rag/src/codeindex_rag/api/routes/static_analysis.py` | Endpoint FastAPI `POST /static-analysis` |
| `rag/src/codeindex_rag/app.py` | Registrazione del nuovo router (modifica) |

**Backend Next.js (TypeScript):**

| File | Descrizione |
|---|---|
| `app/src/types/static-analysis.ts` | Tipi condivisi: `StaticAnalysisFinding`, `EnrichedFinding`, `StaticAnalysisEnrichedResult` |
| `app/src/lib/server/static-analysis.ts` | Fetch al RAG service e normalizzazione della risposta |
| `app/src/lib/server/chat-request.ts` | Schema Zod esteso con campo `staticAnalysis` opzionale (modifica) |
| `app/src/app/api/repos/[id]/chat/route.ts` | Branch static analysis nel POST handler (modifica) |

---

## 6. Decisioni Prese e Motivazioni

### Enrichment nel RAG service, non in Next.js

L'enrichment vive nel RAG service perché `GROQ_API_KEY` è già configurata lì e il pattern `structured_predict` su `PromptTemplate` è identico a quello già validato in `LlamaIndexGroqSummaryGenerator`. Spostare l'enrichment in Next.js avrebbe richiesto l'introduzione di una nuova API key e di una nuova dipendenza (`@anthropic-ai/sdk`) non presenti nell'infrastruttura attuale.

### Riuso delle stesse env var del summary generator

`GroqFindingsEnricher` legge `GROQ_API_KEY`, `RAG_SUMMARY_MODEL` e `RAG_SUMMARY_FALLBACK_MODEL` — le stesse variabili già usate da `LlamaIndexGroqSummaryGenerator`. Nessuna nuova variabile d'ambiente da configurare.

### Branch nel chat route, flusso chat invariato

La biforcazione su `staticAnalysis` nel body è posizionata prima di tutto il codice chat esistente. Se `staticAnalysis` non è presente nel body, il comportamento è identico a prima: nessuna regressione sul flusso chat già funzionante.

### Analisi statica su chunk ChromaDB, non sui sorgenti raw

Per lo spike, l'analisi opera sui chunk già indicizzati in ChromaDB piuttosto che sui file sorgente raw. Questo evita la necessità di un accesso separato al filesystem o a git, sfruttando l'infrastruttura già presente. Il trade-off è che la precisione dell'analisi è limitata dalla granularità dei chunk. Per una soluzione production-ready, si veda la sezione [Limiti e Debito Tecnico](#8-limiti-e-debito-tecnico).

### Regole di analisi statica come pattern matching testuale

Per lo spike sono state implementate regole minimali su pattern testuali (`eval(`, `password`, `TODO`). La scelta è deliberata: l'obiettivo dello spike era validare il flusso end-to-end, non la qualità dell'analisi. Le regole sono sufficienti a produrre findings strutturati che attraversano l'intera pipeline.

---

## 7. Criteri di Completamento — Verifica

| # | Criterio | Stato | Note |
|---|---|---|---|
| 1 | Il backend invoca il tool quando riceve una richiesta di analisi statica valida | ✅ | Branch `staticAnalysis` in `chat/route.ts` → chiama `runStaticAnalysis()` |
| 2 | Con target `"repo"`, analisi sull'intero repository indicizzato | ✅ | `pipeline.run()` senza filtro `where` recupera tutti i chunk del repo |
| 3 | Con target `"file"`, analisi esclusivamente sul file selezionato tramite `filePath` valido | ✅ | `pipeline.run()` con `where: { file_path: { $eq: file_path } }` |
| 4 | Il tool restituisce findings con severità, categoria, `filePath`, linea e descrizione | ✅ | `RawFinding` dataclass + `StaticAnalysisFinding` TypeScript type |
| 5 | I findings vengono processati dal modello AI per generare spiegazioni e suggerimenti | ✅ | `GroqFindingsEnricher.enrich()` via `structured_predict` su `EnrichedFindingList` |
| 6 | L'enrichment AI mantiene i riferimenti originali ai findings | ✅ | `EnrichedFinding` estende `RawFinding`: tutti i campi originali conservati |
| 7 | Nessuna anomalia → esito positivo con summary degli elementi analizzati | ✅ | Branch `findings == []` restituisce `StaticAnalysisResponse` con summary descrittivo |
| 8 | Errore durante l'analisi → errore gestibile dal frontend con messaggio comprensibile | ✅ | `StaticAnalysisError` con codici mappati a HTTP status (404, 422, 502, 500) |
| 9 | Richieste invalide rifiutate con validazione coerente | ✅ | `target: "file"` senza `filePath` → 422; repo non indicizzato → `RepositoryNotIndexedError` → 404 |

---

## 8. Limiti e Debito Tecnico

### Analisi statica: regole minimali

Le regole di analisi implementate sono pattern matching testuale su keyword (`eval(`, `password`, `TODO`). Non costituiscono un'analisi statica reale. Per findings affidabili e precisi a livello di AST, è necessario integrare un tool dedicato come **semgrep** o **ast-grep**, che operino sui sorgenti raw e non sui chunk ChromaDB.

**Trigger per affrontarlo:** quando la user story di analisi statica viene portata in produzione.

### Analisi su chunk, non su sorgenti raw

L'analisi opera sui chunk indicizzati in ChromaDB. Un chunk può contenere un frammento di funzione, non il file completo. Questo introduce falsi negativi (pattern che si trovano a cavallo di due chunk non vengono rilevati) e rende il numero di riga (`start_line` del chunk) una approssimazione, non una posizione esatta.

**Trigger per affrontarlo:** integrazione di semgrep che operi sul repository clonato.

### Nessun test automatizzato

I test descritti per la verifica dei criteri non sono stati aggiunti al codebase come parte dello spike. È prassi normale per uno spike; vanno aggiunti nella user story reale che seguirà.

**Trigger per affrontarlo:** apertura della user story di analisi statica production-ready.

### Nessuna persistenza dei risultati

I findings arricchiti vengono restituiti al browser ma non persistiti su Payload CMS. Non è possibile consultare analisi precedenti o confrontare risultati nel tempo.

**Trigger per affrontarlo:** se emerge come requisito nella user story successiva.

### Termine "MCP" non corrisponde al protocollo Anthropic MCP

Lo spike usa il termine "tool MCP" in senso funzionale. Quello implementato è un endpoint REST (`POST /static-analysis`) nel RAG service FastAPI, non un server che implementa il Model Context Protocol di Anthropic. Se il team intende MCP in senso stretto, l'implementazione di un server MCP formale è un delta separato da valutare.

---

## 9. Conclusione

Lo spike ha risposto positivamente alla domanda di fattibilità. Il flusso end-to-end — ricezione richiesta → recupero chunk da ChromaDB → analisi statica → enrichment AI via Groq → restituzione findings arricchiti — è implementabile sull'architettura attuale di CodeIndex senza introdurre nuove credenziali, nuovi servizi infrastrutturali o breaking changes sul flusso chat esistente.

La scelta chiave è stata collocare l'enrichment AI nel RAG service Python, riutilizzando il pattern `LlamaIndexGroqSummaryGenerator` già validato e le variabili d'ambiente già configurate, invece di introdurre una dipendenza AI nel backend Next.js.

Il prototipo soddisfa tutti e nove i criteri di completamento dichiarati nello spike. Le limitazioni identificate (regole di analisi minimali, analisi su chunk anziché su sorgenti raw, assenza di test e persistenza) sono note e non inficiano la validità dell'approccio architetturale dimostrato.

---

## 10. User Story Suggerita per il Seguito

> **Come sviluppatore, voglio che l'analisi statica usi semgrep sui sorgenti raw del repository clonato, in modo da ottenere findings precisi a livello di AST con numero di riga esatto e nessun falso negativo legato alla granularità dei chunk.**

**Criteri di accettazione aggiuntivi rispetto a questo spike:**
- I findings riportano il numero di riga esatto nel file sorgente, non l'approssimazione del chunk.
- Le regole di analisi sono configurabili (ruleset semgrep selezionabile per linguaggio).
- I risultati di analisi vengono persistiti su Payload CMS e consultabili nella UI.
- I test automatizzati coprono tutti i criteri di completamento.

**Dipendenze:** accesso al repository clonato da parte del RAG service (già disponibile durante la pipeline di indicizzazione in `RepositoryIndexingPipeline`).

---

## Riferimenti

- [FastAPI — documentazione ufficiale](https://fastapi.tiangolo.com)
- [ChromaDB — metadata filtering](https://docs.trychroma.com/guides#filtering-by-metadata)
- [LlamaIndex — structured_predict](https://docs.llamaindex.ai/en/stable/module_guides/querying/structured_outputs/)
- [Groq API — documentazione ufficiale](https://console.groq.com/docs/overview)
- [semgrep — analisi statica open source](https://semgrep.dev/docs/)
- [ast-grep — tool AST-based per code analysis](https://ast-grep.github.io)
- [Model Context Protocol — Anthropic](https://modelcontextprotocol.io/introduction)
