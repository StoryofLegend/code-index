# Caricamento e Validazione URL Git

## Scopo della Funzionalità
Questa funzionalità (rif. Card #13) permette agli utenti (sia visitatori non autenticati che utenti loggati) di inserire l'URL di un repository Git pubblico direttamente dalla homepage. Il sistema si occupa di validare sintatticamente l'URL e di verificare che il repository sia effettivamente accessibile e pubblico, fornendo un feedback immediato all'utente.

## Architettura e Componenti Principali

La funzionalità è divisa in due livelli principali: l'interfaccia utente (Frontend) e la logica di validazione (Utility).

### 1. Interfaccia Utente (UI)
**File:** `app/src/components/ui/gitUrlForm.tsx`
È un "client component" React integrato nella homepage del progetto.
*   **Accessibilità:** Implementa etichette ARIA (`aria-label`, `aria-live="polite"`) per garantire la corretta lettura degli stati da parte degli screen reader.
*   **Gestione degli Stati:** Gestisce in modo asincrono l'invio del form, mostrando immediatamente uno stato di "Loading" in attesa della validazione di rete.
*   **Feedback:** Restituisce "Indicizzazione in corso" se il repository è valido, oppure "Errore: Repository non trovato o inaccessibile" se la validazione fallisce o il repository è privato.

### 2. Logica di Validazione e Interazione API
**File:** `app/src/utils/gitValidation.ts`
Contiene la logica di business e di parsing degli URL, isolata dal componente visivo per facilitare il testing. Espone tre funzioni principali:
*   `parseGitUrl(url)`: Esegue il parsing sicuro di un URL estraendo il `provider` (GitHub o GitLab), l'`owner` e il nome del `repository`.
*   `isValidGitUrl(url)`: Valida il formato dell'URL supportando anche i link terminanti in `.git`.
*   `isPublicGitRepository(url, fetcher)`: Verifica l'effettiva raggiungibilità del repository interrogando le API pubbliche dei provider. Per questioni di flessibilità e testing, accetta un `fetcher` iniettabile.
    *   **GitHub API:** `https://api.github.com/repos/{owner}/{repo}`
    *   **GitLab API:** `https://gitlab.com/api/v4/projects/{owner%2Frepo}`

## Testing e Assicurazione Qualità (QA)
In ottemperanza alla Definition of Done (DoD) e all'approccio TDD/BDD del progetto:
*   **Test Unitari:** La logica in `gitValidation.ts` è interamente coperta da test unitari tramite Vitest (`gitValidation.test.ts`), verificando il parsing corretto, gli edge-case e la gestione dei protocolli non supportati (es. `ftp`).
*   **Test di Accettazione (E2E/BDD):** I criteri di accettazione definiti in Gherkin (`caricamento_git.feature`) sono automatizzati tramite Playwright e Cucumber (`git.steps.ts`). Per garantire il determinismo dei test senza dipendere dalla rete reale, le chiamate alle API di GitHub sono sottoposte a mocking tramite il routing di Playwright.