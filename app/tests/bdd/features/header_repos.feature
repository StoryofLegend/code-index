@header-repos
Feature: Link Repos nell'header
  Come utente sviluppatore
  Voglio vedere nell'header un link alla pagina /repos
  Affinché possa raggiungere rapidamente la sezione di gestione/consultazione repository

  @header-repos
  Scenario: Visualizzazione del link in header
    Given che sono un utente autenticato nell'applicazione
    When viene renderizzata l'interfaccia con l'header
    Then è visibile un link "Repos" nell'header

  @header-repos
  Scenario: Navigazione verso la pagina /repos
    Given che sono un utente autenticato nell'applicazione
    And il link "Repos" è visibile nell'header
    When l'utente clicca sul link "Repos"
    Then l'utente viene reindirizzato alla pagina dei repository

  @header-repos
  Scenario: Evidenza stato attivo
    Given che sono un utente autenticato nell'applicazione
    And che mi trovo nella pagina dei repository
    When l'header viene mostrato
    Then il link "Repos" risulta nello stato attivo
