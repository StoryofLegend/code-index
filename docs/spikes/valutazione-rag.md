# Spike - Sistema di Valutazione RAG con RAGXplain e Interpretabilità

## 1. Obiettivo

Definire e implementare un sistema di valutazione della qualità delle risposte generate dal pipeline RAG di CodeIndex, affinché le spiegazioni del codice siano misurabili, prive di allucinazioni e tecnicamente giustificate tramite metriche quantitative e qualitative.

Il sistema deve affrontare tre problemi distinti: la **valutazione qualitativa** della risposta rispetto al contesto recuperato (assenza di allucinazioni, pertinenza, allineamento), l'**analisi dell'interpretabilità del retrieval** (quali feature della query hanno determinato la scelta dei file sorgente), e la **quantificazione della necessità** dei documenti recuperati (quanto degrada la risposta se si rimuovono i file chiave).

---

## 2. Framework di Valutazione Analizzati

### 2.1 RAGXplain (LLM-as-a-Judge)

RAGXplain è un approccio alla valutazione qualitativa dei sistemi RAG che sfrutta un LLM esterno come giudice. Anziché affidarsi a metriche di similarità testuale classiche, un modello linguistico valuta la risposta generata rispetto al contesto recuperato e alla domanda originale, restituendo uno score (0–1) accompagnato da una spiegazione testuale.

Le tre metriche fondamentali del framework applicato a CodeIndex sono:

- **Context Adherence** (fedeltà): misura quanto le affermazioni della risposta siano tracciabili al codice sorgente recuperato, identificando potenziali allucinazioni.
- **Answer Relevancy** (pertinenza): valuta se la risposta affronta effettivamente la domanda dell'utente.
- **Similarity/Alignment** (allineamento): misura la coerenza tra le necessità espresse nella query e i moduli software recuperati dal retriever.

**Punti di forza:** valutazione sfumata e comprensibile, stessa lingua del dominio applicativo (italiano), produce spiegazioni testuali utili agli sviluppatori, non richiede dataset di riferimento o ground truth.

**Punti di debolezza:** dipende dalla disponibilità e qualità del LLM giudice, introduce latenza e costo per ogni valutazione, il risultato può variare leggermente tra esecuzioni diverse (non deterministico).

### 2.2 RAGAS (Retrieval-Augmented Generation Assessment)

RAGAS è una libreria Python che calcola automaticamente metriche come Faithfulness, Answer Relevance, Context Precision e Context Recall, confrontando risposta, contesto e query tramite decomposizione in affermazioni atomiche e retrieval con LLM.

**Punti di forza:** metriche ben consolidate nella letteratura, pipeline automatizzata, benchmark ripetibili.

**Punti di debolezza:** richiede un LLM esterno per ogni singola affermazione decomposizione, il che moltiplica il costo delle chiamate API. Genera overhead architetturale significativo per un progetto MVP e presuppone risposte in inglese per la maggior parte dei modelli interni. Non adatto come soluzione principale in una fase di spike.

### 2.3 G-Eval (Generative Evaluation)

G-Eval utilizza un LLM per valutare la risposta rispetto a una rubrica esplicita, assegnando uno score su ciascun criterio tramite una chain-of-thought. È la base teorica su cui si appoggia anche il nostro approccio RAGXplain semplificato.

**Punti di forza:** flessibile, personalizzabile, produce ragionamenti intermedi leggibili.

**Punti di debolezza:** molto sensibile alla formulazione del prompt, i risultati variano con modelli diversi, e per ottenere stabilità richiede temperature prossime allo zero e prompt altamente strutturati.

---

## 3. Tecniche di Interpretabilità del Retrieval Analizzate

### 3.1 LIME (Local Interpretable Model-agnostic Explanations)

LIME spiega singole predizioni di un modello opaco perturbando l'input locale e osservando come cambiano gli output. Applicato al RAG, permetterebbe di identificare quali parole della query hanno determinato il recupero di uno specifico file sorgente, costruendo un classificatore lineare locale che approssima il comportamento del retriever.

**Punti di forza:** tecnica consolidata nell'interpretabilità ML, produce feature importance visualizzabili, può essere applicata a qualsiasi retriever trattato come black box.

**Punti di debolezza:** per il retrieval vettoriale richiede di wrappare l'intero retriever come un classificatore testuale, di definire una funzione di perturbazione coerente con il dominio del codice (tokenizzazione per identificatori vs. parole naturali), e di gestire la variabilità intrinseca dei risultati tra perturbazioni. Il costo computazionale di N chiamate al retriever per ogni spiegazione è elevato. La complessità di integrazione in una fase di spike è sproporzionata rispetto al valore aggiunto per il progetto.

**Decisione:** LIME viene escluso dall'implementazione corrente. Il suo criterio di accettazione (identificare le feature che determinano il retrieval) viene soddisfatto con un approccio più semplice e direttamente testabile descritto nella sezione 3.2.

### 3.2 Feature-level Precision/Recall su Identificatori di Codice

Un approccio alternativo e deterministico all'interpretabilità del retrieval consiste nell'estrarre gli **identificatori di codice** presenti nella query (nomi di classi, metodi, variabili in camelCase o snake_case) e confrontarli con quelli presenti nei chunk recuperati.

Questo permette di calcolare due metriche dirette:

- **Precision**: quale frazione degli identificatori nei chunk recuperati è presente anche nella query. Misura quanto il retriever evita rumore.
- **Recall**: quale frazione degli identificatori nella query è coperta dai chunk recuperati. Misura quanto il retriever è completo rispetto alle necessità.

Le **top features** sono gli identificatori che compaiono sia nella query sia nei chunk, rappresentando le feature che hanno effettivamente guidato il retrieval verso quei file.

**Punti di forza:** completamente deterministico, nessuna dipendenza esterna, testabile con unit test, risultato direttamente interpretabile da un sviluppatore, scala a qualsiasi dimensione senza overhead.

**Punti di debolezza:** non cattura la similarità semantica (due parole con lo stesso significato ma diversa forma non vengono collegate), ignora il peso relativo degli identificatori. È una proxy dell'interpretabilità, non una spiegazione causale come LIME.

---

## 4. Analisi della Necessità: PN e PS

### 4.1 Probability of Necessity (PN)

La Probability of Necessity misura se i file chiave recuperati erano **indispensabili** per generare la risposta. Un PN alto indica che senza quei file il sistema non sarebbe in grado di produrre una risposta di qualità comparabile.

Per quantificarla senza eseguire una seconda chiamata al LLM (costosa e non deterministica), si usa la similarità TF-IDF coseno tra il testo della risposta e il testo del contesto. Questa similarità misura la sovrapposizione lessicale tra ciò che il sistema ha scritto e ciò che i documenti contengono:

```
full_relevance    = cosine_sim(tutti i chunk, risposta)
reduced_relevance = cosine_sim(chunk senza i file chiave, risposta)
PN = 1 - (reduced_relevance / full_relevance)
```

Un PN vicino a 1 indica che rimuovendo i file chiave la rilevanza cala drasticamente: quei file erano necessari. Un PN vicino a 0 indica che il retriever ha recuperato ridondanza e i file chiave non erano determinanti.

### 4.2 Performance Shift (PS)

Il Performance Shift è la differenza assoluta tra la rilevanza con contesto completo e quella con contesto ridotto:

```
PS = full_relevance - reduced_relevance
```

Un PS positivo e alto indica un degrado marcato della qualità senza i file chiave. Un PS negativo (teoricamente possibile) indicherebbe che il contesto ridotto è più focalizzato e produce una sovrapposizione lessicale maggiore con la risposta, suggerendo che i file chiave erano in realtà rumore.

### 4.3 Identificazione dei File Chiave

I file chiave sono determinati dal punteggio di retrieval (score di similarità coseno restituito da ChromaDB). Il terzo superiore dei chunk per score viene classificato come "chiave". Questo si basa sull'assunzione che i chunk con score più alto siano quelli che il retriever ha considerato più rilevanti per la query e che quindi abbiano influenzato maggiormente la generazione della risposta.

---

## 5. Confronto delle Soluzioni

| Criterio | RAGXplain (LLM-judge) | RAGAS | Feature P/R | TF-IDF PN/PS |
|---|---|---|---|---|
| Tipo di valutazione | Qualitativa | Qualitativa | Quantitativa | Quantitativa |
| Dipendenza LLM | Sì (1 chiamata) | Sì (N chiamate) | No | No |
| Determinismo | No | No | Sì | Sì |
| Testabilità unitaria | Parziale (mock) | Difficile | Completa | Completa |
| Produce spiegazione testuale | Sì | Sì | No | No |
| Identifica allucinazioni | Sì (context adherence) | Sì (faithfulness) | No | No |
| Costo computazionale | Basso (1 LLM call) | Alto (N calls) | Molto basso | Molto basso |
| Adatto a spike MVP | Sì | No | Sì | Sì |

---

## 6. Scelte Implementative

### 6.1 LLM Giudice

Si riutilizza l'infrastruttura Groq già presente nel progetto, seguendo il pattern `model + fallback_model` già adottato per `GroqChatAnswerGenerator`. Il modello primario è `openai/gpt-oss-120b` (stesso usato per la generazione dei summary), con fallback su `moonshotai/kimi-k2-instruct-0905`. Il prompt richiede un output JSON strutturato con score e spiegazione per ciascuna delle tre metriche, con temperature 0.0 per massimizzare la ripetibilità.

### 6.2 Parsing della Risposta LLM

Il parser JSON è robusto a variazioni comuni nell'output del modello: estrae il contenuto JSON anche se preceduto da testo libero o racchiuso in blocchi markdown (````json`). I valori di score vengono clampati nell'intervallo [0.0, 1.0] per garantire che errori di calibrazione del modello non producano dati non validi.

### 6.3 Estrazione degli Identificatori

L'estrazione usa una regex che cattura token alfanumerici di almeno 3 caratteri che iniziano con lettera o underscore: `\b[a-zA-Z_][a-zA-Z0-9_]{2,}\b`. Una stop list di parole chiave comuni (keywords Python/Java/JS, articoli, preposizioni) filtra i falsi positivi. Questo approccio copre camelCase, PascalCase e snake_case senza richiedere un parser sintattico completo.

### 6.4 Similarità TF-IDF per PN/PS

Si usa `TfidfVectorizer` di scikit-learn (già disponibile come dipendenza del progetto) con `sublinear_tf=True` per attenuare il peso dei termini molto frequenti. La similarità coseno viene calcolata con `cosine_similarity` di scikit-learn. Il flag `sublinear_tf` è importante perché nel codice sorgente alcuni token tecnici (nomi di metodi) possono ripetersi molte volte nello stesso chunk, e senza sublinear TF questo distorcerebbe i vettori.

### 6.5 Struttura del Modulo

Il modulo `evaluation` è organizzato in responsabilità separate:

```
src/codeindex_rag/evaluation/
├── models.py            # Modelli Pydantic (dati puri, nessuna logica)
├── ragxplain.py         # GroqRAGEvaluator (LLM-as-judge, escluso da coverage)
├── feature_analysis.py  # Estrazione identificatori e calcolo P/R (deterministico)
├── necessity.py         # Calcolo PN e PS via TF-IDF (deterministico)
└── report.py            # Assemblaggio del report finale con narrativa testuale
```

L'endpoint `POST /evaluate` è esposto dal router in `api/routes/evaluation.py` e integrato in `app.py`. `ragxplain.py` è escluso dalla soglia di coverage (come `chat/llm.py`) perché chiama un servizio esterno; tutti gli altri moduli sono coperti da test unitari.

---

## 7. Conclusione e Decisione Finale

**Si adotta RAGXplain (LLM-as-judge con Groq) per la valutazione qualitativa, Feature-level Precision/Recall per l'interpretabilità del retrieval, e TF-IDF coseno per PN e PS.**

La scelta di escludere LIME è motivata dall'asimmetria tra complessità di integrazione e valore pratico per il progetto: wrappare un retriever vettoriale come classificatore black-box per LIME richiederebbe centinaia di chiamate a ChromaDB per ogni singola spiegazione, con un overhead non giustificabile in fase di spike. Il criterio di accettazione BDD ("identificare le parole chiave che hanno determinato la scelta del file sorgente") è soddisfatto in modo più diretto e testabile dal confronto degli identificatori di codice.

L'uso di TF-IDF per PN/PS garantisce che i calcoli di necessità siano completamente deterministici, economici e testabili, mantenendo comunque una semantica significativa: la sovrapposizione lessicale tra risposta e contesto è una proxy valida della dipendenza causale della risposta da quel contesto specifico.

**Trigger per rivalutare la decisione:** necessità di una metrica di faithfulness indipendente dal LLM (es. NLI-based), introduzione di un dataset di ground truth che permetta di usare RAGAS in modo affidabile, oppure adozione di un framework di osservabilità LLM che già integri LIME o SHAP sul retriever.

---

## 8. Esempio di Utilizzo

Prerequisito: server RAG avviato su `http://localhost:8000`.

```bash
cat > /tmp/eval_test.json <<'EOF'
{
  "question": "Come funziona il metodo authenticate?",
  "answer": "Il metodo authenticate verifica le credenziali dell'utente tramite il servizio di autenticazione.",
  "chunks": [
    {
      "text": "def authenticate(self, user_id): pass",
      "file_path": "src/auth.py",
      "score": 0.91
    }
  ],
  "run_necessity": true
}
EOF

curl -s -X POST http://localhost:8000/evaluate \
  -H "Content-Type: application/json" \
  -d @/tmp/eval_test.json \
  | python3 -m json.tool
```

Risultato ottenuto (2026-06-03):

```
context_adherence.score  : 0.10  — allucinazione rilevata (il corpo è solo `pass`)
answer_relevancy.score   : 0.20
similarity.score         : 0.90  — file corretto recuperato
feature_analysis.top_features       : ["authenticate"]
necessity.probability_of_necessity  : 1.00
necessity.performance_shift         : 0.08
```

---

## Riferimenti

- [RAGXplain - Spiegabilità nei sistemi RAG](https://arxiv.org/abs/2412.16073)
- [RAGAS - Automated Evaluation of RAG](https://docs.ragas.io/)
- [G-Eval: NLG Evaluation using GPT-4](https://arxiv.org/abs/2303.16634)
- [LIME: Local Interpretable Model-agnostic Explanations](https://arxiv.org/abs/1602.04938)
- [TF-IDF Vectorizer - scikit-learn](https://scikit-learn.org/stable/modules/generated/sklearn.feature_extraction.text.TfidfVectorizer.html)
- [Cosine Similarity - scikit-learn](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.pairwise.cosine_similarity.html)
- [Groq API - Modelli disponibili](https://console.groq.com/docs/models)
