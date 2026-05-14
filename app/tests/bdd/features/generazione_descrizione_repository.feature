@repository-description
Feature: Generazione descrizione automatica della repository
  Come utente
  Voglio ricevere una descrizione generale della repository
  Affinché possa comprenderne rapidamente scopo, componenti e architettura

  Scenario: Generazione descrizione dopo indicizzazione completata
    Given che un repository è stato indicizzato con successo
    And il suo stato è "Pronto per le domande"
    When accedo alla vista del repository
    Then il sistema mostra la descrizione generata automaticamente
    And la descrizione include lo scopo generale della repository
    And la descrizione include i principali componenti o moduli
    And la descrizione include una panoramica dell'architettura

  Scenario: Visualizzazione descrizione già generata
    Given che un repository è stato indicizzato con successo
    And una descrizione è già stata generata
    When accedo alla vista del repository
    Then il sistema mostra la descrizione esistente senza rigenerarla

  Scenario: Errore durante la generazione della descrizione
    Given che un repository è in errore durante la generazione della descrizione
    When accedo alla vista del repository
    Then il sistema mostra un messaggio di errore sulla descrizione
    And posso ritentare la generazione rilanciando l'analisi
