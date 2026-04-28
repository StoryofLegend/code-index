# Spike Architetturale - Strategia di Chunking ed Embedding per Codice Sorgente

## 1. Obiettivo

Definire la strategia di frammentazione dei contenuti in input alla pipeline RAG di CodeIndex e il modello di embedding più adatti, tenendo conto di quattro vincoli principali: coerenza dei chunk, qualità del retrieval su codice e documentazione tecnica.

L'obiettivo non è solo spezzare il contenuto in frammenti di dimensione gestibile, ma costruire nodi semanticamente utili per il retriever: nel codice sorgente, un metodo o una classe dovrebbero rimanere uniti il più possibile; nei `README`, invece, è importante preservare la coerenza di sezioni, spiegazioni e snippet correlati.

---

## 2. Strategie di Chunking Analizzate

### 2.1 SentenceSplitter / TokenTextSplitter

I parser testuali generici di LlamaIndex dividono il contenuto in base a token, caratteri o separatori generici come newline e punteggiatura. Sono il default più semplice da adottare e non introducono dipendenze esterne.

**Punti di forza:** integrazione immediata, nessun setup aggiuntivo, performance molto elevate, comportamento prevedibile su testo naturale e documentazione.

**Punti di debolezza:** ignorano la struttura del linguaggio sorgente. Un metodo può essere spezzato a metà, una firma puo finire in un chunk e il corpo in quello successivo, e il retriever perde proprio il contesto logico che dovrebbe restituire.

### 2.2 CodeSplitter (tree-sitter)

`CodeSplitter` usa `tree-sitter` per costruire l'AST del file e derivare chunk coerenti con la sintassi del linguaggio. L'approccio è molto più adatto a repository software, perché preserva blocchi logici come classi, funzioni, metodi e sezioni strutturate.

**Punti di forza:** chunk semanticamente consistenti, migliore qualità del retrieval, supporto al contesto tramite `chunk_lines_overlap`, maggiore allineamento con l'obiettivo di indicizzare codice e non testo generico.

**Punti di debolezza:** richiede dipendenze aggiuntive (`tree-sitter` e grammatiche dei linguaggi supportati), una mappatura estensione -> linguaggio, e un costo computazionale leggermente superiore rispetto agli splitter testuali.

### 2.3 SemanticSplitter (Approccio Statistico/Vettoriale)

A differenza dei parser basati su regole, `SemanticSplitter` utilizza il modello di embedding per calcolare la distanza semantica tra frasi o blocchi successivi. Quando la differenza di significato tra due segmenti supera una certa soglia (`breakpoint`), il parser crea un nuovo nodo.

**Punti di forza:** estremamente adattivo. Può raggruppare testo descrittivo, snippet e sezioni correlate anche se separate da linee vuote o piccoli cambi di formattazione, basandosi sulla coerenza dell'argomento trattato. Questo lo rende particolarmente interessante per `README`, guide tecniche e documentazione markdown.

**Punti di debolezza:** richiede una chiamata al modello di embedding per ogni potenziale taglio, rendendo l'indicizzazione più lenta e più pesante in termini di computazione locale. Sul codice sorgente puro rischia inoltre di essere meno preciso del `CodeSplitter`, perche non ragiona su delimitatori sintattici come parentesi, blocchi o indentazione, ma solo sulla distribuzione dei vettori.

---

## 3. Modelli di Embedding Analizzati

### 3.1 all-MiniLM-L6-v2

`all-MiniLM-L6-v2` è il baseline più leggero: gira bene su CPU e ha requisiti hardware quasi nulli.

**Punti di forza:** velocissimo, semplicissimo da integrare, ideale per prototipi locali o macchine molto limitate.

**Punti di debolezza:** finestra di contesto ridotta e nessuna specializzazione sul codice. Per CodeIndex rischia di trattare il sorgente come testo naturale, perdendo relazioni sintattiche e semantiche importanti.

### 3.2 jina-embeddings-v2-base-code

`jina-embeddings-v2-base-code` è pensato esplicitamente per code search e documentazione tecnica. E' il candidato più allineato al problema che stiamo risolvendo.

**Punti di forza:** specializzazione sul codice, buona gestione di chunk ampi, ottimo compromesso tra qualità del retrieval e fattibilità su CPU, particolarmente adatto se usiamo `CodeSplitter` con blocchi consistenti.

**Punti di debolezza:** più pesante dei modelli generalisti base e con un consumo di memoria superiore durante l'inferenza.

### 3.3 nomic-embed-text

`nomic-embed-text` è una scelta molto valida se l'architettura prevede già Ollama come runtime locale per i modelli.

**Punti di forza:** buona qualità, contesto ampio, gestione dell'hardware delegata a Ollama, esperienza operativa semplice se il demon è gia presente nello stack.

**Punti di debolezza:** introduce una dipendenza architetturale aggiuntiva rispetto a un'integrazione Python pura. Per un MVP, questo significa più moving parts da installare, monitorare e documentare.

### 3.4 Famiglia BGE (`bge-small-en`, `bge-base-en`, `bge-m3`)

La famiglia BGE rappresenta il compromesso più classico tra qualità semantica e costo operativo. `bge-small-en` privilegia leggerezza e velocità, `bge-base-en` alza la qualità mantenendo una buona efficienza, mentre `bge-m3` offre il profilo più flessibile, soprattutto in scenari multilingua o misti codice + documentazione.

**Punti di forza:** ecosistema solido, facile reperibilità via HuggingFace, buon comportamento su retrieval generale, opzioni scalabili dal setup leggero a quello più ricco.

**Punti di debolezza:** non nascono come modelli specializzati sul codice. `bge-m3` è molto interessante per scenari futuri, ma è anche il più complesso da configurare e tarare correttamente.

---

## 4. Confronto rispetto ai Vincoli di CodeIndex

### 4.1 Chunking

| Criterio                                   | SentenceSplitter / TokenTextSplitter | CodeSplitter                | SemanticSplitter                      |
| ------------------------------------------ | ------------------------------------ | --------------------------- | ------------------------------------- |
| Coerenza sintattica su codice              | Bassa                                | Alta                        | Media/Bassa                           |
| Coerenza tematica su README/documentazione | Media                                | Bassa                       | Alta                                  |
| Velocita di integrazione                   | Alta                                 | Media                       | Media                                 |
| Costo computazionale in indicizzazione     | Basso                                | Medio                       | Alto                                  |
| Dipendenze aggiuntive                      | Nessuna                              | `tree-sitter` + grammatiche | Modello di embedding durante lo split |
| Aderenza all'input attuale (`README`)      | Media                                | Bassa                       | Alta                                  |

Il trade-off dipende dal tipo di contenuto. `CodeSplitter` resta la scelta migliore quando il sistema indicizza file sorgente veri e propri, mentre `SemanticSplitter` è più adatto quando l'input reale e documentale, come nel caso attuale dei `README` forniti al sistema RAG. Gli splitter testuali restano il fallback più semplice, ma con minore qualità del retrieval.

### 4.2 Embedding

| Modello                        | Specializzazione su codice | Costo operativo | Qualità attesa per CodeIndex   | Note                                 |
| ------------------------------ | -------------------------- | --------------- | ------------------------------ | ------------------------------------ |
| `all-MiniLM-L6-v2`             | Bassa                      | Molto basso     | Sufficiente solo come baseline | Ideale per test rapidi               |
| `jina-embeddings-v2-base-code` | Alta                       | Medio           | Alta                           | Miglior fit per code search in MVP   |
| `nomic-embed-text`             | Media/Alta                 | Medio           | Alta                           | Molto valido se adottiamo gia Ollama |
| `bge-small-en`                 | Bassa/Media                | Basso           | Media                          | Compromesso leggero                  |
| `bge-base-en`                  | Media                      | Medio           | Medio/Alta                     | Scelta generalista solida            |
| `bge-m3`                       | Media                      | Medio/Alto      | Alta in scenari misti          | Forte flessibilita, più tuning       |

Il trade-off qui è tra specializzazione e complessità operativa: `all-MiniLM-L6-v2` è molto economico ma troppo debole sul codice, `nomic-embed-text` è ottimo se l'infrastruttura Ollama esiste già, mentre `jina-embeddings-v2-base-code` offre il miglior equilibrio tra aderenza al dominio, fattibilità tecnica e qualità del retrieval.

---

## 5. Scelte strutturali

Ai fini di ottenere una struttura solida, si considera l'introduzione di varie tecniche che migliorino fin da subito l'efficacia del Retrieval.
Per raggiungere questo scopo si è valutato di introdurre:

- **Re-ranker**: un modello di re-ranking (es. un cross-encoder come `BAAI/bge-reranker-base`) **rivaluta e riordina** i risultati in base alla reale rilevanza rispetto alla query. Questo secondo passaggio è più costoso computazionalmente ma opera su un insieme già ristretto di candidati, migliorando sensibilmente la precisione dei chunk passati al contesto del LLM.
- **Adaptive-k**: anziché fissare staticamente il numero di documenti recuperati, il sistema **regola dinamicamente il valore di k** in base a segnali come la distribuzione dei punteggi di similarità o una soglia minima di confidence. In questo modo si evita sia di passare al LLM troppo poco contesto (risposte incomplete) sia troppo (rumore e potenziale degrado della qualità).
- **Hybrid search**: **combinazione di ricerca vettoriale** (dense retrieval, basata su embedding semantici) **e ricerca keyword-based** (sparse retrieval, tipicamente BM25). I due segnali vengono fusi tramite Reciprocal Rank Fusion (RRF) o una pesatura lineare, consentendo di catturare sia la similarità semantica sia la corrispondenza lessicale esatta - particolarmente utile su codebase dove nomi di funzioni, classi e simboli specifici devono essere ritrovati con precisione.

Per completare il quadro, l'introduzione di **metadati** è inevitabile ai fini di ridurre le allucinazioni e di ottimizzare il retrieval. Ad ogni chunk vengono associati metadati strutturati quali: **1. percorso del file, 2. id del repository, 3. linguaggio di programmazione, 4. chunk type: nome della funzione o classe di appartenenza, 5. numero di riga iniziale e riga finale del chunk considerato**. Questi metadati assolvono una duplice funzione: da un lato abilitano il **metadata filtering** in fase di retrieval (restringendo la ricerca a porzioni rilevanti della codebase), dall'altro **arricchiscono il contesto** fornito al LLM, riducendo il rischio che la risposta generata sia scollegata dalla struttura effettiva del progetto.

---

## 6. Conclusione e Decisione Finale

**Adottiamo `SemanticSplitter` e `CodeSplitter` come strategia ibrida di chunking per gli input forniti al sistema CodeIndex e `jina-embeddings-v2-base-code` come modello di embedding di riferimento.**

La motivazione è duplice. Da un lato, l'input attuale del sistema è composto da `README` e contenuti markdown: in questo scenario, `SemanticSplitter` preserva meglio la coerenza tematica delle sezioni e produce chunk più utili per il retrieval rispetto a uno splitter puramente posizionale. Dall'altro, i sorgente necessitano un parsing via AST che viene effettuato con `CodeSplitter`, un node-parser creato per il codice sorgente e basato appunto su Abstract Syntax Tree (AST) che si adatta perfettamente al nostro caso d'uso.
Il modello di embedding scelto è `jina-embeddings-v2-base-code` che resta l'opzione più coerente con il dominio applicativo, perché gestisce bene sia documentazione tecnica sia snippet di codice, senza imporre una dipendenza infrastrutturale aggiuntiva come Ollama.

Per mantenere il sistema estendibile, conviene isolare fin da subito due responsabilità in moduli separati: una `ChunkingStrategy` configurabile per tipo di file e una `EmbeddingProvider` astratta, così da poter introdurre una strategia ibrida del tipo `README -> SemanticSplitter` e `file sorgente -> CodeSplitter` senza toccare la pipeline di ingestion.

A supporto della pipeline di retrieval, le scelte strutturali introducono un **re-ranker** che rivaluta i candidati recuperati migliorando la precisione del contesto passato al LLM, mentre **adaptive-k** e **hybrid search** verranno introdotti in una fase successiva. Ogni chunk viene inoltre arricchito di **metadati strutturati** (percorso file, repository, linguaggio, tipo di chunk, righe di riferimento) che abilitano il **metadata filtering** e riducono il rischio di risposte slegate dalla struttura reale del progetto.

**Trigger per rivalutare la decisione:** estensione dell'ingestion ai file sorgente del repository oltre ai `README`, introduzione ufficiale di Ollama nello stack di deploy, necessita di retrieval multilingua su codice + documentazione, oppure pressione forte su memoria/latency che renda preferibile un modello più leggero come `bge-small-en`.

---

## Riferimenti

- [LlamaIndex - Node Parsers](https://docs.llamaindex.ai/en/stable/module_guides/loading/node_parsers/)
- [tree-sitter - Repository ufficiale](https://github.com/tree-sitter/tree-sitter)
- [Sentence Transformers - all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
- [Jina AI - jina-embeddings-v2-base-code](https://huggingface.co/jinaai/jina-embeddings-v2-base-code)
- [Ollama - nomic-embed-text](https://ollama.com/library/nomic-embed-text)
- [BAAI - bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5)
- [BAAI - bge-base-en-v1.5](https://huggingface.co/BAAI/bge-base-en-v1.5)
- [BAAI - bge-m3](https://huggingface.co/BAAI/bge-m3)
- [BAAI - bge-reranker-base](https://huggingface.co/BAAI/bge-reranker-base)
