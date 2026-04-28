# Spike Architetturale - Selezione del LLM e Vector Database

## Indice

- [1. Obiettivo](#1-obiettivo)
- [2. LLM Analizzati](#2-llm-analizzati)
- [3. Vector Database Analizzati](#3-vector-database-analizzati)
- [4. Framework Orchestrazione](#4-framework-orchestrazione)
- [5. Confronto rispetto ai Vincoli di CodeIndex](#5-confronto-rispetto-ai-vincoli-di-codeindex)
- [6. Conclusione e Decisione Finale](#6-conclusione-e-decisione-finale)
- [7. Stack RAG Definitivo per MVP](#7-stack-rag-definitivo-per-mvp)
- [Riferimenti](#riferimenti)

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

**Cons:** rate limit giornaliero di token più restrittivo rispetto a modelli locali; i dati vengono inviati a Groq; meno affidabile per task complessi di comprensione del codice rispetto a modelli più grandi.

### Benchmark di valutazione per modelli

#### HumanEval

Sviluppato da OpenAI nel 2021, HumanEval è uno dei benchmark più usati per valutare la **capacità di generare codice**. Contiene 164 problemi di programmazione in Python, ciascuno con una descrizione in linguaggio naturale (docstring) e un insieme di test case. Il modello deve scrivere il corpo della funzione a partire dalla firma e dalla docstring. La metrica principale è **pass@k**: la probabilità che almeno una delle _k_ soluzioni generate superi tutti i test. Nel nostro caso sono valutate a **pass@1**.

#### MBPP (Mostly Basic Python Problems)

Creato da Google, MBPP raccoglie circa **500 problemi di programmazione Python** di difficoltà elementare o media, pensati per rispecchiare esercizi tipici di programmatori alle prime armi. Ogni problema include una descrizione testuale, una soluzione di riferimento e tre test case. È spesso usato in coppia con HumanEval per avere una valutazione più ampia delle capacità di coding, coprendo uno stile di problem-solving più variegato.

#### EvalPlus

EvalPlus è un framework che **estende e potenzia** benchmark esistenti come HumanEval e MBPP. Il problema principale dei benchmark originali è che i loro test case sono pochi e spesso poco rigorosi, rendendo possibile "passare" anche con soluzioni difettose. EvalPlus aggiunge automaticamente un numero molto maggiore di test case generati (anche con l'ausilio di LLM e fuzzing), rendendo la valutazione molto più robusta.

#### MMLU (Massive Multitask Language Understanding)

MMLU valuta la **conoscenza e il ragionamento** dei modelli su 57 discipline accademiche e professionali, tra cui matematica, storia, diritto, medicina, fisica, etica e molte altre. Ogni domanda è a scelta multipla (4 opzioni). Il benchmark copre livelli che vanno dalla scuola superiore fino alla competenza professionale avanzata, ed è diventato uno standard de facto per misurare la **cultura generale e il ragionamento multi-dominio** di un LLM. La metrica è semplicemente l'accuratezza percentuale.

---

### Modelli

| Model-Evaluation              | Params | HumanEval | MBPP | EvalPlus | MMLU |
| ----------------------------- | ------ | --------- | ---- | -------- | ---- |
| **Modelli locali**            |
| GPT-4o                        | —      | 92.1      | 86.8 | 84.4     | 85.7 |
| Qwen2.5-Coder Instruct (3B)   | 3B     | 84.1      | 73.6 | 75.2     | 61.2 |
| Qwen2.5-Coder Instruct (7B)   | 7B     | 88.4      | 83.5 | 81.9     | 67.6 |
| CodeLlama Instruct (7B)       | 7B     | 33.5      | 52.1 | —        | 38.5 |
| DeepSeek-Coder (1.3B)         | 1.3B   | 28.7      | 55.4 | —        | 25.8 |
| DeepSeek-Coder (6.7B)         | 6.7B   | 47.6      | 70.2 | —        | 38.0 |
| CodeGemma (7B)                | 7B     | 44.5      | 55.2 | —        | —    |
| StarCoder2 (3B)               | 3B     | 31.7      | 57.4 | —        | 36.6 |
| StarCoder2 (7B)               | 7B     | 35.4      | 54.4 | —        | 38.8 |
| LLaMA 3.1 Instruct (8B)       | 8B     | 72.6      | —    | 72.8     | 69.4 |
|                               |
| **Modelli Large / API-based** |
| Kimi K2-Instruct-0905 (32B)   | ~1T    | 93.3      | —    | 80.3     | 89.5 |
| LLaMA 3.3 (70B)               | 70B    | 88.4      | —    | 87.6     | 86.0 |
| GPT-OSS (120B)                | 120B   | 87.0      | —    | —        | 90.0 |

> **Note:**
>
> - I modelli nella sezione _Large / API-based_ verrebbero utilizzati tramite **Groq API**.
> - GPT-4o è indicato solo per fini di benchmark.

### 2.1 Qwen2.5-Coder Instruct (3B / 7B)

Qwen2.5-Coder è la famiglia di modelli code-specialized di Alibaba, ottimizzata per task di generazione e comprensione del codice. Disponibile in varianti da 3B a 72B parametri, è progettata per essere deployabile anche su hardware consumer.

**Punti di forza**: performance di coding eccellenti per la dimensione (HumanEval 84.1 a 3B, 88.4 a 7B); open-weight, liberamente scaricabile e self-hostabile; ottima scelta per pipeline RAG su codice; buon bilanciamento qualità/costo computazionale; supportato da vLLM e Ollama.

**Punti di debolezza**: specializzazione sul codice penalizza i task generalisti (MMLU 61.2 a 3B, 67.6 a 7B); la variante 3B mostra limiti su ragionamento complesso multi-step.

---

### 2.2 CodeLlama Instruct (7B)

CodeLlama Instruct è la versione fine-tuned per istruzioni di CodeLlama, il modello code-specialized di Meta basato su Llama 2. È uno dei primi modelli open-source dedicati alla generazione di codice ad aver raggiunto una qualità competitiva.

**Punti di forza**: open-weight con licenza permissiva; buon punto di partenza per fine-tuning custom su codebase proprietarie; ampio supporto da parte dell'ecosistema (Ollama, llama.cpp, vLLM); footprint computazionale contenuto a 7B.

**Punti di debolezza**: performance significativamente inferiori rispetto alle alternative più recenti (HumanEval 33.5, MBPP 52.1, MMLU 38.5); superato da Qwen2.5-Coder e DeepSeek-Coder sulla maggior parte dei benchmark; basato su Llama 2, architettura ormai datata rispetto a Llama 3.x.

---

### 2.3 DeepSeek-Coder (1.3B / 6.7B)

DeepSeek-Coder è la famiglia code-specialized di DeepSeek, addestrata su un corpus misto di codice e testo naturale. Disponibile in varianti compatte (1.3B, 6.7B) fino a 33B, è progettata per massimizzare le performance di coding a parità di parametri.

**Punti di forza**: performance sorprendenti per la dimensione, soprattutto a 6.7B (HumanEval 47.6, MBPP 70.2); open-weight; ottimizzato per completamento e spiegazione di codice; ottima scelta per deployment edge o su hardware vincolato.

**Punti di debolezza**: la variante 1.3B mostra performance deboli su tutti i benchmark (HumanEval 28.7, MMLU 25.8), adatta solo a task molto semplici; capability generaliste limitate; superato dalle versioni più recenti DeepSeek-V2/V3 per task complessi.

---

### 2.4 CodeGemma (7B)

CodeGemma è il modello code-specialized di Google DeepMind, basato sull'architettura Gemma e ottimizzato per completamento e generazione di codice. È progettato per essere leggero ed efficiente, deployabile su hardware consumer.

**Punti di forza**: open-weight con licenza Google permissiva; footprint contenuto (7B), compatibile con deployment su singola GPU consumer; buone performance di coding per la dimensione (HumanEval 60.4, MBPP 55.2); supportato nativamente da Hugging Face e Ollama.

**Punti di debolezza**: performance di coding inferiori rispetto a Qwen2.5-Coder 7B e DeepSeek-Coder 6.7B nella stessa fascia dimensionale; dato MMLU assente nel confronto, limitando la valutazione delle capability generaliste; meno aggiornato rispetto alle alternative più recenti della concorrenza.

---

### 2.5 StarCoder2 (3B / 7B)

StarCoder2 è la seconda generazione di modelli code-specialized sviluppata da BigCode (Hugging Face + ServiceNow), addestrata su The Stack v2, un corpus multilingua di codice sorgente di alta qualità proveniente da oltre 600 linguaggi di programmazione.

**Punti di forza**: open-weight con licenza BigCode permissiva; corpus di training di altissima qualità e trasparenza (The Stack v2, con opt-out per i repository); supporto nativo a oltre 600 linguaggi di programmazione; buona scelta per task di code completion su linguaggi di nicchia.

**Punti di debolezza**: performance generali inferiori rispetto alle alternative più recenti nella stessa fascia dimensionale (HumanEval 31.7 a 3B, 35.4 a 7B; MMLU 36.6–38.8); capacità generaliste molto limitate; superato nettamente da Qwen2.5-Coder e DeepSeek-Coder su quasi tutti i benchmark di coding standard.

---

### 2.6 Llama 3.1 Instruct (8B)

Llama 3.1 Instruct è la versione instruction-tuned da 8B parametri della famiglia Llama 3.1 di Meta. È progettata per essere il punto di ingresso ottimale nell'ecosistema Llama: deployabile su un singolo GPU consumer, con performance generaliste solide per la sua dimensione.

**Punti di forza**: open-weight con licenza Meta permissiva per uso commerciale; deployabile su hardware consumer (singola GPU da 16GB VRAM); ottimo supporto ecosistema (Ollama, llama.cpp, vLLM, Hugging Face); buon generalismo (MMLU 69.4) per 8B parametri; ideale per prototipazione locale rapida.

**Punti di debolezza**: performance di coding nella media (HumanEval 72.6, EvalPlus 72.8), inferiori a modelli code-specialized della stessa fascia; la dimensione da 8B limita il ragionamento su task molto complessi; superato dalla variante 70B su quasi tutti i benchmark in modo netto.

---

### 2.7 Llama 3.3 Versatile (70B)

Llama 3.3 Versatile è la variante da 70B della famiglia Llama 3.3 di Meta, ottimizzata per un ampio spettro di task generalisti e di coding. Nel contesto di questa analisi viene utilizzato tramite API Groq, che ne azzera i costi infrastrutturali e ne esalta le performance con latenza molto bassa, rendendolo di fatto il modello open-weight più conveniente in questa fascia di qualità.

**Punti di forza**: performance eccellenti e bilanciate su tutti i benchmark (HumanEval 88.4, EvalPlus 87.6, MMLU 86.0); su Groq raggiunge velocità di inferenza molto superiori al self-hosting, con latenza paragonabile a modelli molto più piccoli; costo API Groq competitivo per la qualità offerta; ampio supporto da LangChain, LlamaIndex e altri framework RAG.

**Punti di debolezza**: dipendenza dall'infrastruttura Groq per il deployment (no self-hosting in questo scenario); soggetto ai rate limit Groq, potenzialmente limitante su pipeline ad alto throughput parallelo; a parità di costo API, Kimi K2 offre performance superiori su coding puro.

---

### 2.8 GPT-OSS (120B)

GPT-OSS è un modello open-weight da 120B parametri rilasciato da OpenAI. Nel contesto di questa analisi viene utilizzato tramite API Groq, eliminando la complessità del self-hosting di un modello di questa dimensione e garantendo latenza contenuta. Raggiunge il punteggio MMLU più alto tra tutti i modelli nel confronto (90.0).

**Punti di forza**: conoscenza generalista eccellente (MMLU 90.0, il più alto del confronto); primo modello open-weight di OpenAI di fascia alta; su Groq il costo e la latenza del modello da 120B diventano accessibili senza infrastruttura dedicata; architettura e training pipeline di qualità OpenAI su un modello liberamente utilizzabile.

**Punti di debolezza**: dati di coding (HumanEval, MBPP, EvalPlus) assenti nel confronto, limitando la valutazione per pipeline RAG su codice; disponibilità sul catalogo Groq da verificare (modello recente); a parità di accesso API, Kimi K2 e Llama 3.3 hanno benchmark di coding documentati più completi.

---

### 2.9 Kimi K2-Instruct-0905 (1T parametri totali, 32B attivi)

Kimi K2-Instruct-0905 è il modello di punta di Moonshot AI, basato su un'architettura Mixture-of-Experts (MoE) con 1 trilione di parametri totali e 32B attivi per token. Nel contesto di questa analisi viene utilizzato tramite API Groq, eliminando completamente l'onere infrastrutturale del self-hosting e beneficiando della latenza ultra-bassa garantita dall'hardware LPU di Groq.

**Punti di forza**: performance top su coding (HumanEval 93.3, EvalPlus 80.33) e knowledge generalista (MMLU 89.5); architettura MoE efficiente — attiva solo 32B parametri per inferenza; context window da 256k token, ideale per codebase di grandi dimensioni; eccellente su benchmark agentici (SWE-Bench 69.2%); su Groq beneficia di throughput elevato e latenza contenuta senza gestione infrastrutturale.

**Punti di debolezza**: dipendenza da disponibilità del modello sul catalogo Groq (soggetta a variazioni); modello relativamente nuovo, ecosistema di integrazioni ancora in maturazione; dati MBPP assenti nella documentazione ufficiale.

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

## 4. Framework Orchestrazione

### 4.1 LlamaIndex

LlamaIndex è un framework progettato specificamente per costruire pipeline di retrieval-augmented generation (RAG). Si concentra sulla gestione, indicizzazione e interrogazione di dati esterni (documenti, database, API) per alimentarli in modo efficiente nei modelli linguistici.

**Punti di forza:** progettato nativamente per RAG; astrazioni ad alto livello (Index, Retriever, Query Engine) che semplificano molto lo sviluppo; ottima gestione della fase di ingestion (chunking, parsing, metadata); integrazione diretta con molti vector store; ideale per prototipi rapidi e applicazioni document-centriche.

**Punti di debolezza:** meno flessibile per orchestrazioni complesse (workflow articolati o multi-step reasoning); alcune astrazioni possono risultare “opinionated” e limitanti in casi avanzati; ecosistema leggermente meno maturo rispetto a LangChain per use case non-RAG.

---

### 4.2 LangChain

LangChain è un framework general-purpose per costruire applicazioni basate su LLM, con un focus sull’orchestrazione di catene di operazioni (chains), agenti e integrazioni con servizi esterni.

**Punti di forza:** estrema flessibilità; supporto per agenti, tool calling e workflow complessi; vasto ecosistema di integrazioni (database, API, vector store, modelli); adatto a costruire sistemi avanzati oltre il semplice RAG (es. automazioni, agenti multi-tool).

**Punti di debolezza:** maggiore complessità concettuale; API in continua evoluzione (breaking changes frequenti); curva di apprendimento più ripida; per semplici pipeline RAG può risultare più verboso e meno diretto rispetto a LlamaIndex.

---

## 5. Confronto rispetto ai Vincoli di CodeIndex

### LLM

Dopo un'attenta analisi, la selezione ricade sui modelli Qwen2.5-Coder Instruct 3B (eccellente in coding tasks ma anche comprensione generale MMLU) e Kimi K2-Instruct-0905 (migliore tra quelli a disposizione da Groq) che nonostante l'uso tramite API implichi una dipendenza e un invio di dati, ha performance eccellenti che non possono essere ignorate.

Si testano, a questo punto, i tempi di esecuzione dei modelli su un PC Consumer Intel i3-10100, 16GB RAM, NO-GPU.

| Criterio            | Qwen2.5-Coder 3B | Kimi K2-Instruct-0905 (API) |
| ------------------- | ---------------- | --------------------------- |
| Tempo di esecuzione | 15.64 sec        | 1.31 sec                    |

Non c'è confronto, il modello utilizzato tramite Groq API ha performance migliori su tutti i benchmark e una velocità nettamente superiore che rende l'utilizzo molto agevole.

### Vector Database

| Criterio                    | ChromaDB | FAISS   | Qdrant             |
| --------------------------- | -------- | ------- | ------------------ |
| Velocità di integrazione    | Alta     | Bassa   | Media              |
| Performance su larga scala  | Media    | Alta    | Alta               |
| Filtraggio metadata         | Buono    | Manuale | Eccellente         |
| Persistenza out-of-the-box  | Sì       | No      | Sì (con config)    |
| Dipendenze infrastrutturali | Nessuna  | Nessuna | Docker (opzionale) |

### Framework Orchestrazione

| Aspetto                  | LlamaIndex                                 | LangChain                                               |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------- |
| **Approccio**            | Focalizzato su retrieval e gestione dati   | Orchestrazione e logica applicativa                     |
| **Facilità d’uso (RAG)** | Più immediato                              | Più boilerplate                                         |
| **Flessibilità**         | Media                                      | Molto alta                                              |
| **Use case ideale**      | Document QA, knowledge base, prototipi RAG | Agenti, workflow complessi, integrazioni multi-servizio |

---

## 6. Conclusione e Decisione Finale

### LLM: Modello

Adottiamo **Kimi K2-Instruct-0905** come LLM primario per la fase MVP.

Alla fine considerando l'applicativo nel suo complesso, l'aspetto di privacy nelle request ai modelli è relativo, in quanto il codice è pubblico se caricato dal link github e si può predisporre una pipeline, eventualmente, per evitare la condivisione di informazioni riservate.

Nel piano gratuito, il modello `moonshotai/kimi-k2-instruct-0905` è disponibile con limiti di 60 RequestPerMinute, 1.000 RequestPerDay, 10.000 TokenPerMinute e 300.000 TokenPerDay. Per il carico previsto nell'MVP, queste soglie risultano più che sufficienti per un utente medio. In una fase successiva sarà comunque possibile passare ad un piano a pagamento per supportare volumi piu elevati e superare i vincoli del free tier.

### Vector DB: ChromaDB

Adottiamo **ChromaDB** come vector store per la fase MVP.

L'assenza di dipendenze infrastrutturali aggiuntive, la persistenza automatica su disco, e l'integrazione nativa con LlamaIndex sono i fattori determinanti. ChromaDB è sufficiente per i volumi attesi in MVP.

### Orchestratore: LlamaIndex

Adottiamo **LlamaIndex** come orchestratore per la RAG per la fase MVP.

Data la sua gestione nativa della fase di Ingestion, la sua natura data-centric fondamentale per RAG e la sua integrazione diretta con vector store, LlamaIndex offre astrazioni ad alto livello pensate esattamente per questo scenario, semplificando in modo significativo la costruzione della pipeline.

---

## 7. Stack RAG Definitivo per MVP

| Componente      | Scelta                | Motivazione                                                                                                         |
| --------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Embedding model | vedi spike chunking   | vedi spike chunking                                                                                                 |
| LLM             | Kimi K2-0905-Instruct | Può reggere parecchie richieste, ottime performance in coding.                                                      |
| LLM fallback    | GPT-OSS (120B)        | Può reggere nuove richieste anche se i token del principale sono esauriti, ottime performance in tutti i benchmark. |
| Vector DB       | ChromaDB (embedded)   | Semplicità, no infra, persistenza.                                                                                  |
| Orchestrazione  | LlamaIndex            | Document-centric, ingestion nativa, integrazione con vector store.                                                  |

---

## Riferimenti

- [LLM Stats - piattaforma di benchmark di modelli](https://llm-stats.com/)
- [StarCoder 2 - paper ufficiale](https://arxiv.org/pdf/2402.19173)
- [Qwen2.5-Coder - paper ufficiale](https://arxiv.org/pdf/2409.12186)
- [DeepSeek-Coder - paper ufficiale](https://arxiv.org/pdf/2401.14196)
- [HuggingFace - modelli](https://huggingface.co/)
- [Ollama — documentazione ufficiale](https://ollama.com)
- [Groq API - documentazione ufficiale](https://groq.com)
- [ChromaDB — documentazione ufficiale](https://docs.trychroma.com)
- [Qdrant — documentazione ufficiale](https://qdrant.tech/documentation)
- [LlamaIndex](https://developers.llamaindex.ai/python/framework/use_cases/q_and_a/)
