# Spike Architetturale — Selezione del LLM e Vector Database 

## 1. Obiettivo

Identificare la combinazione ottimale di Large Language Model (LLM) e Vector Database da adottare per l'implementazione della tecnica RAG all'interno di CodeIndex, considerando il vincolo esclusivo di risorse accessibili e la necessità di rispondere a query in linguaggio naturale su repository software di varie dimensioni.

---

## 2. LLM Analizzati

### Possibilità infrastrutturali:  
**Locale**  
Ollama è un runtime locale che consente di eseguire modelli open-source direttamente sulla macchina di sviluppo o su server, senza dipendenza da API cloud a pagamento.   

**Pros:** Nessun invio di codice sorgente a terze parti (privacy del repository), nessun rate limiting, facilmente integrabile con LangChain/LlamaIndex tramite provider `ollama`.  

**Cons:** dipendenza dall'hardware locale (la qualità dell'8B può essere insufficiente per ragionamenti complessi su codice); impossibile da usare su macchine senza GPU significativa in modo fluido; i modelli scaricati occupano 4–40 GB su disco.

**Cloud API(Groq Free)**  
Groq offre inferenza accelerata su hardware proprietario con un piano free (30/60 RPM). La latenza è notevolmente inferiore rispetto ad altri provider per via dell'architettura LPU.

**Pros:** velocità di inferenza eccezionale, ottimo per prototipi dove la reattività è prioritaria, API compatibile con OpenAI SDK (drop-in replacement).

**Cons:** rate limit giornaliero di token più restrittivo rispetto a Gemini; i dati vengono inviati a Groq; meno affidabile per task complessi di comprensione del codice rispetto a modelli più grandi.

### 2.1 Llama 3.1 (8B / 70B)

Il modello Llama 3.1 8B è adatto per ambienti con GPU consumer (8–16 GB VRAM) e produce risposte coerenti su task di comprensione del codice. La variante 70B, eseguibile su hardware più potente on in Groq via API, offre qualità comparabile a modelli commerciali.

---

### 2.2 Qwen2.5-Coder
---

### 2.3 Deepseek Coder

---

## 3. Vector Database Analizzati

### 3.1 ChromaDB

ChromaDB è un vector store embedded, scritto in Python, progettato per la semplicità di integrazione in pipeline RAG. Funziona in-process (nessun server separato), persiste su disco tramite SQLite, e supporta nativamente LangChain e LlamaIndex.

**Punti di forza:** installazione banale (`pip install chromadb`), API intuitiva, nessuna infrastruttura aggiuntiva, persistenza automatica, ottimo per MVP e sviluppo locale.

**Punti di debolezza:** performance degradano su collezioni molto grandi (> 500.000 vettori); non progettato per deployment distribuito; funzionalità di filtraggio metadata più limitate rispetto ad alternative.

---

### 3.2 FAISS (Facebook AI Similarity Search)

FAISS è una libreria C++ con binding Python, ottimizzata per ricerca vettoriale ad alta performance. Non include persistenza nativa né un layer API; richiede serializzazione manuale degli indici su disco.

**Punti di forza:** performance eccellenti anche su milioni di vettori, ottimizzato per GPU, flessibilità nell'indexing (IVF, HNSW, PQ).

**Punti di debolezza:** API di basso livello (richiede gestione manuale di indici, mapping ID→metadati, persistenza); non adatta per un MVP rapido; curva di apprendimento significativa rispetto al valore aggiunto nella fase iniziale.

---

### 3.3 Qdrant (self-hosted / in-memory)

Qdrant è un vector database Rust-native con un client Python maturo. Può essere eseguito completamente in-memory (senza Docker) per sviluppo, o via Docker per un ambiente più vicino alla produzione.

**Punti di forza:** performance eccellenti, ricche capacità di filtraggio sui metadati, API REST + gRPC, supporto nativo per payload strutturati (utile per archiviare path, linguaggio, funzione di ogni chunk), ottima documentazione.

**Punti di debolezza:** richiede Docker per il deployment "reale" (aggiunge complessità all'onboarding); la modalità in-memory non persiste tra i riavvii senza configurazione aggiuntiva.

---

## 4. Confronto rispetto ai Vincoli di CodeIndex

### LLM

| Criterio | Modello1 | Modello2 | Modello3 |
|---|---|---|---|


### Vector Database

| Criterio | ChromaDB | FAISS | Qdrant |
|---|---|---|---|
| Velocità di integrazione (MVP) | Alta | Bassa | Media |
| Performance su larga scala | Media | Alta | Alta |
| Filtraggio metadata | Buono | Manuale | Eccellente |
| Persistenza out-of-the-box | Sì | No | Sì (con config) |
| Dipendenze infrastrutturali | Nessuna | Nessuna | Docker (opzionale) |

---

## 5. Conclusione e Decisione Finale

### LLM: Modello — con fallback locale Ollama

Adottiamo **Modello** come LLM primario per la fase MVP.

### Vector DB: ChromaDB

Adottiamo **ChromaDB** come vector store per la fase MVP.

L'assenza di dipendenze infrastrutturali aggiuntive, la persistenza automatica su disco, e l'integrazione nativa con LlamaIndex sono i fattori determinanti. ChromaDB è sufficiente per i volumi attesi in MVP (repository di medie dimensioni, fino a ~50.000 chunk).

Per rendere la futura migrazione a Qdrant non invasiva, tutta la logica di embedding e retrieval sarà isolata in un modulo `/retrieval/vector_store.py` che esponga un'interfaccia astratta `VectorStore`.

**Trigger per rivalutare la migrazione a Qdrant:** degrado delle performance di query oltre 500ms su collezioni > 100.000 chunk, oppure necessità di filtraggio avanzato per linguaggio/repository/autore.

---

## 6. Stack RAG Definitivo per MVP

| Componente | Scelta | Motivazione |
|---|---|---|
| Embedding model |  |  |
| LLM |  |  |
| LLM fallback |  |  |
| Vector DB | ChromaDB (embedded) | Semplicità, no infra, persistenza auto |
| Orchestrazione | LlamaIndex | Astrazione provider, RAG chain pronta |

---

## 7. Action Items

| Priorità | Azione | Owner |
|---|---|---|

---

## Riferimenti

- [Ollama — documentazione ufficiale](https://ollama.com)
- [Groq API - documentazione ufficiale](https://groq.com)
- [ChromaDB — documentazione ufficiale](https://docs.trychroma.com)
- [Qdrant — documentazione ufficiale](https://qdrant.tech/documentation)
- [LlamaIndex](https://developers.llamaindex.ai/python/framework/use_cases/q_and_a/)