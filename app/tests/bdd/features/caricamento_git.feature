Feature: Caricamento link Git
  Come utente sviluppatore
  Voglio poter inserire l'URL di un repository Git pubblico
  Affinché il sistema possa iniziare ad analizzarne il codice sorgente

  Scenario: Inserimento repository valido
    Given che mi trovo sulla homepage dell'applicazione
    When inserisco l'URL di un repository Git valido "https://github.com/microsoft/TypeScript"
    And clicco su "Analizza"
    Then visualizzo prima un messaggio di loading
    And poi visualizzo messaggio di conferma di "Indicizzazione in corso"

  Scenario: Inserimento repository non valido
    Given che mi trovo sulla homepage dell'applicazione
    When inserisco l'URL di un repository Git non valido "https://github.com/repository-privata/inaccessibile"
    And clicco su "Analizza"
    Then visualizzo messaggio di errore "Errore: Repository non trovato o inaccessibile."