# Spike: Inizializzazione del Vector Database

## Obiettivo

Istanziare e configurare ChromaDB nell'ambiente di sviluppo, definire gli script di connessione iniziali e verificare che il RAG Service possa raggiungere il database, in modo che sia pronto a ricevere gli embedding del codice sorgente nei prossimi sprint.

---

## Decisioni Prese

### ChromaDB come server HTTP separato

ChromaDB supporta due modalità operative: **in-process** (libreria Python embeddable) e **HTTP server** (container indipendente). È stata scelta la modalità HTTP server per i seguenti motivi:

- È coerente con l'architettura definita nello spike architetturale: solo il RAG Service accede a ChromaDB, mai Next.js direttamente. Avere ChromaDB come processo separato rende questo confine esplicito e verificabile.
- Permette di mantenere i dati vettoriali persistenti su un volume Docker indipendentemente dal ciclo di vita del RAG Service.
- Facilita la scalabilità futura: il server ChromaDB può essere sostituito da un'istanza remota senza modificare il codice del RAG Service.

### Collection unica con filtro per `repo_id`

Tutti i chunk di tutte le repository vengono salvati in una singola collection `code_chunks`. L'isolamento tra repository diverse avviene tramite il metadata `repo_id` passato come filtro `where` ad ogni query. Questa scelta evita la proliferazione di collection e semplifica la gestione, come documentato nello spike architetturale (sezione 6).

La collection usa la **similarità coseno** (`hnsw:space: cosine`), più adatta alla ricerca semantica su testo rispetto alla distanza euclidea predefinita.

### Singleton client

Il client ChromaDB è istanziato una sola volta per processo tramite una variabile globale `_client`. Questo evita di aprire una nuova connessione HTTP ad ogni request FastAPI, riducendo la latenza e il numero di connessioni aperte.

---

## Struttura Creata

```
rag-service/
├── app/
│   ├── __init__.py
│   ├── main.py          # FastAPI app, startup check, /health endpoint
│   └── db/
│       ├── __init__.py
│       └── chroma.py    # Singleton client e get_or_create_collection
├── .env.example         # Variabili documentate senza valori sensibili (committato)
├── .env                 # Valori reali (gitignored)
├── requirements.txt
└── Dockerfile
```

Il `docker-compose.yml` esistente è stato esteso con due nuovi servizi:

- **`chromadb`**: immagine ufficiale `chromadb/chroma:0.5.15`, porta `8001` esposta all'host, volume `chroma_data` per la persistenza.
- **`rag-service`**: build dal Dockerfile Python, porta `8000` esposta all'host, dipendente da `chromadb`.

---

## Configurazione delle Variabili d'Ambiente

Le variabili sensibili sono gestite tramite file `.env` gitignored. Il file `.env.example` committato documenta le variabili necessarie senza esporre valori reali.

| Variabile | Valore in Docker | Valore in locale |
|---|---|---|
| `CHROMA_HOST` | `chromadb` (nome servizio interno) | `localhost` |
| `CHROMA_PORT` | `8000` (porta interna container) | `8001` (porta mappata) |
| `NEXTJS_WEBHOOK_URL` | `http://app:3000/api/internal/webhook` | `http://localhost:3000/api/internal/webhook` |
| `NEXTJS_WEBHOOK_SECRET` | segreto condiviso | segreto condiviso |

> **Nota:** dentro la rete Docker i container si raggiungono per nome di servizio, non per `localhost`. La porta interna di ChromaDB è `8000`; la `8001` è la mappatura verso l'host per l'accesso locale diretto.


---

## Verifica

```bash
docker compose -f app/docker-compose.yml up chromadb rag-service --build
```

All'avvio il RAG Service esegue `client.heartbeat()` e crea la collection `code_chunks` se non esiste. In caso di ChromaDB non raggiungibile, il processo termina immediatamente con un'eccezione esplicita.

Endpoint di verifica:

```bash
curl http://localhost:8000/health
# {"status":"ok","chroma":true}
```

---

## Criteri di Accettazione

| Criterio | Stato |
|---|---|
| Il database è raggiungibile dall'applicazione backend | Verificato via `/health` e `startup_event` |
| Le credenziali sono configurate in modo sicuro | `.env` gitignored, `.env.example` committato |

---

## Riferimenti

- [ChromaDB — Documentazione ufficiale](https://docs.trychroma.com/)
- [Spike Architetturale: Architettura di Sistema e Flusso UX](./architettura-e-ux.md)
- [Spike: Selezione LLM e Vector Database](./selezione-llm-vectordb.md)
