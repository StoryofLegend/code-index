@repository-list
Feature: Lista dei repository
  Come utente sviluppatore
  Voglio visualizzare una dashboard con tutti i repository che ho precedentemente indicizzato
  Affinche possa selezionarne rapidamente uno per fargli domande senza reinserire l'URL

  Scenario: Visualizzazione lista repository indicizzati
    Given che ho gia indicizzato con successo i repository "Progetto-Alpha" e "Progetto-Beta"
    When accedo alla dashboard dell'applicazione
    Then visualizzo una lista contenente "Progetto-Alpha" e "Progetto-Beta" con il loro stato attuale
    And per ogni repository viene mostrato il relativo stato attuale
    And i repository pronti all'uso mostrano lo stato "Pronto per le domande"

  Scenario: Accesso rapido a un repository
    Given che visualizzo la lista dei repository indicizzati
    When seleziono un repository dalla dashboard
    Then vengo reindirizzato alla pagina dedicata al repository selezionato

  Scenario: Nessun repository disponibile
    Given che non ho repository indicizzati
    When accedo alla dashboard dell'applicazione
    Then visualizzo un messaggio informativo che indica l'assenza di repository disponibili
