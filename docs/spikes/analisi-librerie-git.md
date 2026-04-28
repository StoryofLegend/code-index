# Spike Architetturale — Analisi delle Librerie di Parsing per Repository Git

## 1. Obiettivo

Identificare la libreria Python più adatta per gestire la clonazione e la scansione dell'albero dei file dei repository Git all'interno della pipeline di indicizzazione di CodeIndex, tenendo conto di due vincoli principali: velocità di integrazione per l'MVP e rispetto del timeout massimo di 5 minuti per l'indicizzazione.

---

## 2. Librerie Analizzate

### 2.1 GitPython

GitPython è un wrapper Python attorno al binario `git` installato sul sistema. Le operazioni di scansione dell'albero e lettura dei blob vengono delegate a invocazioni `subprocess`, il che introduce un overhead per ogni accesso a un oggetto Git. L'API ad oggetti (`Repo`, `Tree`, `Blob`) è tuttavia molto leggibile e non richiede conoscenze approfondite delle strutture interne di Git.

**Punti di forza:** API intuitiva, documentazione eccellente, integrazione rapida, nessuna dipendenza nativa da compilare oltre al binario `git`.

**Punti di debolezza:** l'overhead di subprocess degrada le performance su repository grandi (> 2.000 file). Il rischio di avvicinarsi al limite di timeout è reale su codebase enterprise, ma mitigabile con filtraggio aggressivo (shallow clone, whitelist di estensioni, esclusione di directory non rilevanti, cap sul numero massimo di file).

### 2.2 PyGit2

PyGit2 è un binding Python per **libgit2**, una reimplementazione C delle strutture dati di Git. Non invoca il binario `git`: tutte le operazioni avvengono in C tramite FFI, con un throughput significativamente superiore e un uso di memoria più contenuto. Su repository equivalenti a quelli testati con GitPython (~800 file / ~50 MB), PyGit2 completa la scansione in un tempo da 3 a 10 volte inferiore.

**Punti di forza:** performance nettamente migliori, basso utilizzo di memoria, thread-safe (apre la porta a parallelizzazione futura), nessuna dipendenza dal binario `git`.

**Punti di debolezza:** curva di apprendimento più ripida (l'API rispecchia le strutture interne di Git: `Oid`, `Walker`, `peel()`), installazione più complessa (richiede libgit2 o pacchetti di sistema aggiuntivi nel Dockerfile), documentazione meno ricca rispetto a GitPython.

### 2.3 Dulwich

Dulwich è un'implementazione Python puro del protocollo Git. Non dipende né dal binario `git` né da librerie C, ma le performance sono inferiori a GitPython. Non è raccomandata per CodeIndex.

---

## 3. Confronto rispetto ai Vincoli di CodeIndex

| Criterio                         | GitPython          | PyGit2 |
| -------------------------------- | ------------------ | ------ |
| Velocità di integrazione (MVP)   | Alta               | Media  |
| Performance su repository grandi | Media              | Alta   |
| Rischio timeout 5 min            | Medio (mitigabile) | Basso  |
| Complessità di installazione     | Bassa              | Media  |
| Documentazione / Community       | Eccellente         | Buona  |

Il trade-off è chiaro: GitPython riduce il rischio di ritardi nello Sprint 1; PyGit2 riduce il rischio operativo in produzione su repository di grandi dimensioni. Entrambe le preoccupazioni sono legittime, ma hanno priorità diverse nella fase attuale.

---

## 4. Conclusione e Decisione Finale

**Adottiamo GitPython per la fase di MVP.**

La velocità di integrazione e la leggibilità del codice sono i fattori determinanti in questa fase. Il rischio di timeout è reale ma gestibile con quattro mitigazioni da implementare fin dall'inizio: shallow clone (`--depth=1`), whitelist di estensioni sorgente, blacklist di directory irrilevanti (`node_modules`, `dist`, `__pycache__`, ecc.), e un cap configurabile sul numero massimo di file indicizzabili per repository.

Per rendere la futura migrazione a PyGit2 non invasiva, isoliamo fin da subito la logica di clonazione e scansione dell'albero in un modulo dedicato (`codeindex/indexer/git_provider.py`) che esponga un'interfaccia astratta `GitProvider`. La sostituzione del provider non richiederà modifiche alla pipeline di chunking o embedding.

**Trigger per rivalutare la migrazione a PyGit2:** più del 10% delle sessioni di indicizzazione supera il timeout, oppure la user base inizia a indicizzare frequentemente repository con più di 2.000 file sorgente.

---

### 4.1 Action Items

| Priorità | Azione                                                                                              | Owner                                 |
| -------- | --------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Alta     | Implementare `GitPythonProvider` con le mitigazioni di performance descritte                        | Andrea Spagnolo / Riccardo Pellegrino |
| Alta     | Aggiungere `git` al Dockerfile e configurare la pipeline CI/CD                                      | Davide Falanga                        |
| Media    | Definire la whitelist di estensioni e la blacklist di directory (Card "Esclusione automatica file") | Team (da condividere in review)       |
| Media    | Aggiungere metriche di durata dell'indicizzazione per monitorare il rischio timeout                 | Andrea Spagnolo                       |
| Bassa    | Aprire una epic/card di backlog: "Valutare migrazione a PyGit2" con i trigger definiti              | Riccardo Pellegrino (Product Owner)   |

---

## Riferimenti

- [GitPython — Documentazione ufficiale](https://gitpython.readthedocs.io/en/stable/)
- [PyGit2 — Documentazione ufficiale](https://www.pygit2.org/)
- [libgit2 — Repository ufficiale](https://libgit2.org/)
