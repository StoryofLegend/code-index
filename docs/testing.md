# Testing dell'applicazione

Questo documento descrive la strategia di testing, la struttura delle cartelle e i comandi disponibili per il progetto `app/`.

## Panoramica

| Livello     | Strumento             | Posizione                         | Quando usarlo                                     |
| ----------- | --------------------- | --------------------------------- | ------------------------------------------------- |
| Unit        | Vitest                | `tests/unit/`, `src/**/*.test.ts` | Funzioni pure, moduli isolati, dipendenze in mock |
| Integration | Vitest                | `tests/int/`                      | Istanza reale di Payload, query al database       |
| E2E         | Playwright            | `tests/e2e/`                      | Automazione browser, smoke test di regressione    |
| BDD         | Cucumber + Playwright | `tests/bdd/`                      | Scenari di accettazione scritti in Gherkin        |

```
app/tests/
├── unit/          # Test unitari Vitest  (*.test.ts)
├── int/           # Test di integrazione Vitest  (*.int.spec.ts)
├── e2e/           # Test end-to-end Playwright  (*.e2e.spec.ts)
├── bdd/
│   ├── features/  # Feature file Gherkin  (*.feature)
│   ├── support/   # World, hook
│   └── steps/     # Step definition  (*.steps.ts)
└── helpers/       # Utility condivise tra i test
```

## Comandi

Tutti i comandi vanno eseguiti dalla cartella `app/` con `pnpm`.

| Comando              | Cosa esegue                                                     |
| -------------------- | --------------------------------------------------------------- |
| `pnpm test`          | unit → integrazione → e2e (BDD escluso)                         |
| `pnpm test:unit`     | Vitest, solo progetto `unit`                                    |
| `pnpm test:int`      | Vitest, solo progetto `int`                                     |
| `pnpm test:coverage` | Vitest `unit` + `int` con report HTML e Cobertura               |
| `pnpm test:e2e`      | Playwright (`tests/e2e/`)                                       |
| `pnpm test:bdd`      | Avvia il dev server → esegue Cucumber (`tests/bdd/`)            |
| `pnpm cucumber`      | Esegue Cucumber direttamente (il server deve già essere attivo) |

## Vitest — unit & integrazione

> I **test unitari** verificano una singola funzione o modulo in completo isolamento — niente database, niente rete, niente framework. Vanno scritti ogni volta che si aggiunge una funzione pura o una logica con condizioni ramificate. Girano in millisecondi e offrono il ciclo di feedback più rapido.
>
> I **test di integrazione** verificano che più componenti reali (Payload, SQLite, le collezioni) funzionino correttamente insieme. Vanno scritti quando serve avere fiducia che una query al database, un hook o una regola di access control si comporti correttamente a livello di API, senza un browser.

La configurazione si trova in [`app/vitest.config.mts`](../app/vitest.config.mts). Definisce due **progetti Vitest**:

- **`unit`** — ambiente `node`, include `tests/unit/**/*.test.ts` e `src/**/*.test.ts` collocati con il codice. Nessun setup file; perfettamente isolati.
- **`int`** — ambiente `node`, include `tests/int/**/*.int.spec.ts`, carica `vitest.setup.ts` (dotenv). Avvia una vera istanza Payload + SQLite.

Per eseguire un singolo progetto: `pnpm vitest run --project unit`.

### Coverage frontend

Il comando:

```bash
cd app
pnpm test:coverage
```

genera:

- `coverage/index.html` — report HTML consultabile in locale o come artefatto GitLab.
- `coverage/cobertura-coverage.xml` — report Cobertura letto dalla pipeline GitLab.

La soglia minima e pari all'80% per linee, branch, funzioni e statement.
Il gate misura la logica deterministica dell'applicazione ed esclude file
generati, dichiarativi o puramente presentazionali come tipi Payload e
componenti UI.

### Test unitari e mocking

I test unitari si trovano in `tests/unit/`. Convenzioni:

- Nome file: `<soggetto>.test.ts`
- Usa **`vi.mock`** per sostituire le dipendenze di un modulo (equivalente Vitest di `@Mock` in Mockito).
- Usa **`vi.fn()`** per creare stub standalone.
- Usa **`vi.spyOn`** per osservare le chiamate su implementazioni reali.

Esempio — mock di un'importazione di modulo:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/utils/slugify", () => ({
  slugify: vi.fn((text: string) => `mocked-${text}`),
}));

import { slugify } from "@/utils/slugify";

describe("componente che usa slugify (in mock)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("delega la creazione dello slug a slugify", () => {
    slugify("My Post");
    expect(slugify).toHaveBeenCalledWith("My Post");
  });
});
```

Esempi funzionanti: [`tests/unit/utils/slugify.test.ts`](../app/tests/unit/utils/slugify.test.ts) e [`tests/unit/api/slugCollection.test.ts`](../app/tests/unit/api/slugCollection.test.ts).

Riferimento: [Documentazione mocking di Vitest](https://vitest.dev/guide/mocking).

### Test di integrazione

I test di integrazione si trovano in `tests/int/`. Importano `@/payload.config` e chiamano la Payload Local API contro un database SQLite in-memory inizializzato da `vitest.setup.ts`.

> Le variabili in `app/test.env` (se presenti) vengono caricate tramite `dotenv` in `vitest.setup.ts`.

## Playwright — smoke test E2E

> I **test E2E** guidano un browser reale contro l'applicazione in esecuzione e verificano che interi flussi utente funzionino dall'inizio alla fine. Vanno scritti per ogni percorso critico (caricamento pagina, navigazione, invio form) che si vuole proteggere dalle regressioni. Sono più lenti dei test unitari, ma individuano problemi che emergono solo in un sistema completamente assemblato.

Configurazione: [`app/playwright.config.ts`](../app/playwright.config.ts).

I file di test si trovano in `tests/e2e/` e seguono la convenzione `*.e2e.spec.ts`. Playwright avvia automaticamente il dev server di Next.js (`pnpm dev`) tramite `webServer` prima di eseguire i test.

```bash
# Installa i browser una sola volta
pnpm exec playwright install
# Poi esegui
pnpm test:e2e
```

**Usa i file Playwright** quando vuoi asserzioni browser veloci e co-locate che beneficiano del parallelismo, dei retry e del trace viewer integrati in Playwright Test.

## Cucumber + Playwright — test di accettazione BDD

> I **test di accettazione BDD** descrivono il comportamento in linguaggio Given/When/Then comprensibile sia dagli sviluppatori che da stakeholder non tecnici. Va scritto uno scenario `.feature` quando un requisito deve essere concordato con un product owner o fungere da documentazione vivente. Internamente guidano anch'essi un browser reale tramite Playwright.

I feature file (`*.feature`) si trovano in `tests/bdd/features/`. Le step definition usano un `PlaywrightWorld` personalizzato che espone `this.page`, `this.context` e `this.browser`.

### Struttura

| File                         | Ruolo                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `tests/bdd/support/world.ts` | Definisce `PlaywrightWorld`; espone `baseURL`, `page`, `context`, `browser`                       |
| `tests/bdd/support/hooks.ts` | `BeforeAll`/`AfterAll` — avvio/chiusura Chromium; `Before`/`After` — contesto fresco per scenario |
| `tests/bdd/steps/*.steps.ts` | Step definition che usano `this.page`                                                             |
| `cucumber.config.mjs`        | Configurazione Cucumber (percorsi, import, formatter)                                             |

### Come aggiungere uno scenario

Per implementare una nuova storia utente in BDD, segui questi due passi:

1. Crea un file `.feature` in `tests/bdd/features/` traducendo la storia utente da Trello in scenari Gherkin (Given/When/Then). Puoi prendere spunto da [`homepage.feature`](../app/tests/bdd/features/homepage.feature).
2. Implementa le step definition corrispondenti in `tests/bdd/steps/`, riutilizzando dove possibile gli hook e il world già definiti in `tests/bdd/support/`.

### Esecuzione dei test BDD

`pnpm test:bdd` usa `start-server-and-test` per:

1. Avviare `pnpm dev` (Next.js su `http://localhost:3000`).
2. Attendere che il server risponda.
3. Eseguire `pnpm cucumber` (Cucumber con `tsx/esm` per TypeScript).
4. Fermare il server al termine di Cucumber.

Se il server è già attivo in locale, si può saltare l'attesa:

```bash
pnpm cucumber
```

**Usa i file `.feature`** quando un requisito è espresso in linguaggio di business (Given/When/Then) e gli stakeholder devono poterlo leggere o scrivere.

### Prerequisiti

- `pnpm exec playwright install` — installa Chromium (condiviso con `test:e2e`).
- La variabile d'ambiente `BASE_URL` sovrascrive `http://localhost:3000` per il world BDD (utile in CI quando si punta a un server di staging).

## Coverage backend RAG

Dal servizio `rag/`:

```bash
python -m pip install -r requirements.txt -r requirements-dev.txt
pytest --cov
```

Il comando genera `htmlcov/index.html` e `coverage.xml` in formato Cobertura.
La soglia minima e pari all'80%; `.coveragerc` esclude adapter verso servizi
esterni e moduli non deterministici non coperti dalla suite standard.
