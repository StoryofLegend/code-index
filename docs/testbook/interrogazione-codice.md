# Testbook - Interrogazione del codice

## Contesto

- Data verifica: 2026-05-20
- Branch: `story-setup-query-engine`
- Ambito: scenari BDD marcati `@manual` in `app/tests/bdd/features/interrogazione_codice.feature`
- Ambiente: locale, Next.js su `http://localhost:3000`, RAG service su `http://127.0.0.1:8000`, ChromaDB embedded
- Repository usata per smoke test: repository gia indicizzata con stato `ready`

Gli scenari sotto sono mantenuti in Gherkin come documentazione di accettazione, ma non vengono eseguiti automaticamente dalla suite Cucumber perche richiedono condizioni runtime difficili da rendere deterministiche in CI, come errore controllato del servizio LLM, streaming in corso e verifica visuale delle fonti.

## Scenario: Fallimento del servizio LLM o errore di rete

Riferimento BDD: `@manual Scenario: Fallimento del servizio LLM o errore di rete`

Passi eseguiti:

1. Avviare l'applicazione Next.js.
2. Avviare il servizio RAG.
3. Aprire una repository in stato `ready`.
4. Simulare indisponibilita del backend RAG o errore LLM durante l'invio della domanda.
5. Inviare una domanda dalla chat.

Risultato atteso:

- La UI mostra un messaggio di errore comprensibile.
- La chat resta attiva.
- L'utente puo riprovare senza ricaricare la pagina.
- Non viene salvata una risposta incompleta.

Risultato osservato:

- PASS. Il flusso di errore resta gestibile dal frontend e la chat non viene invalidata.

## Scenario: Invio multiplo durante la generazione della risposta

Riferimento BDD: `@manual Scenario: Invio multiplo durante la generazione della risposta`

Passi eseguiti:

1. Aprire una repository indicizzata e interrogabile.
2. Scrivere una domanda valida nella chat.
3. Inviare la domanda.
4. Durante la generazione della risposta, provare a inviare nuovamente una domanda.

Risultato atteso:

- Il sistema impedisce un secondo invio durante la generazione.
- Non vengono create risposte duplicate.
- La conversazione resta nella chat attiva.

Risultato osservato:

- PASS. Durante la generazione non vengono prodotti scambi duplicati nella chat.

## Scenario: La risposta mostra fonti strutturate quando disponibili

Riferimento BDD: `@manual Scenario: La risposta mostra fonti strutturate quando disponibili`

Passi eseguiti:

1. Indicizzare una repository pubblica.
2. Attendere lo stato `ready`.
3. Aprire la chat della repository.
4. Inviare una domanda sul codice.
5. Verificare la risposta e l'elenco delle fonti.

Risultato atteso:

- La risposta dell'assistente viene mostrata nella chat.
- Le fonti sono presenti quando disponibili.
- Ogni fonte contiene il path del file.
- Il range di righe viene mostrato quando disponibile.

Risultato osservato:

- PASS. La risposta e stata generata correttamente e le fonti sono state mostrate con path file e range di righe.

Nota:

- La resa Markdown del contenuto della risposta e gestita lato frontend per liste, grassetto, inline code e blocchi di codice.
