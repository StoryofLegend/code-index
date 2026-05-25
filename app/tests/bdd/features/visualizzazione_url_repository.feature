@repository-url
Feature: Visualizzazione URL repository
  Come utente sviluppatore
  Voglio visualizzare l'URL della repository
  Affinché io possa raggiungere il repository su Github ed osservare il codice comodamente

  Scenario: Visualizzazione URL in repository indicizzata
    Given che esiste una repository indicizzata a cui ho accesso
    When mi trovo sulla pagina di dettaglio della repository
    Then visualizzo l'url cliccabile del repository originale
