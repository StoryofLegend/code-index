# Scenari di accettazione per lo stato dell'indicizzazione (vedi docs/spikes/architettura-e-ux.md).
# @pending: esclusi dalla suite predefinita (cucumber.config.mjs → tags: not @pending).
# Dopo le step definition: rimuovi @pending dal feature o usa -t "@indexing and not @pending" se sposti @pending solo su alcuni scenario.

@indexing
Feature: Stato dell'indicizzazione della repository
  Come utente che ha avviato l'analisi di un repository
  Voglio vedere chiaramente quando l'indicizzazione è completata, fallita o in timeout
  Affinché io sappia se posso usare la chat contestuale sul codice

  Scenario: Indicizzazione completata con successo
    Given che ho avviato l'indicizzazione di un repository pubblico e sono sulla pagina della repository
    When la pipeline di indicizzazione termina con successo (clone, resoconto e vettorializzazione)
    Then lo stato della repository risulta "pronto" e posso porre domande nella chat

  Scenario: Indicizzazione terminata in errore
    Given che ho avviato l'indicizzazione di un repository pubblico e sono sulla pagina della repository
    When il servizio di indicizzazione incontra un errore irrecuperabile in una qualsiasi fase della pipeline
    Then lo stato della repository risulta "errore" con un messaggio esplicativo
    And la chat contestuale non è disponibile finché il problema non viene risolto o l'indicizzazione non viene riavviata

  Scenario: Timeout durante l'indicizzazione
    Given che ho avviato l'indicizzazione di un repository pubblico e la clonazione è completata con successo
    When il tempo totale del job di indicizzazione supera la soglia massima configurata per l'ambiente
    Then il sistema interrompe l'operazione
    And visualizzo un alert "Errore: Timeout raggiunto. Il repository è troppo grande per essere elaborato."
    And la chat contestuale non è disponibile
