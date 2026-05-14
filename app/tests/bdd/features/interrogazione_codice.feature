# Scenari da docs/interrogazione-codice.md (MVP: una chat per utente e repo — vedi docs/interrogazione-codice.md).

Feature: Interrogazione del codice
  Come sviluppatore voglio porre domande nella chat della repository indicizzata
  così da ottenere risposte contestuali e le fonti quando disponibili.

  Scenario: Risposta a query nella chat con repository pronta
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    When invio nella chat la domanda "Dove viene utilizzata la funzione X?"
    Then vedo il mio messaggio nella chat
    And compare una risposta dell'assistente che contiene testo simulato dal server

  Scenario: Prima domanda nella sessione unica vuota
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    When invio nella chat la domanda "Qual è l'entry point principale?"
    Then vedo il messaggio "Qual è l'entry point principale?" nella chat
    And compare una risposta dell'assistente che contiene testo simulato dal server
    And il campo chat resta disponibile

  Scenario: Tentativo di invio di una query vuota
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    When la barra di testo della chat è vuota
    Then il pulsante di invio della chat risulta disabilitato

  Scenario: Repository non disponibile per l'interrogazione
    Given che sono autenticato
    And che esiste una repository in stato "pending" a cui ho accesso
    And che sono sulla pagina della repository
    Then non è visibile il campo di input della chat pronto all'uso
    And è visibile il testo "Repository trovata"

  Scenario: Repository in errore non disponibile per l'interrogazione
    Given che sono autenticato
    And che esiste una repository in stato "error" a cui ho accesso
    And che sono sulla pagina della repository
    Then il campo di input della chat è disabilitato
    And è visibile il testo "Repository non interrogabile."

  @pending
  Scenario: Fallimento del servizio LLM o errore di rete
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    When invio nella chat una domanda e il servizio LLM restituisce un errore
    Then vedo un messaggio di errore comprensibile
    And il campo chat resta disponibile
    And posso riprovare senza ricaricare la pagina

  @pending
  Scenario: Invio multiplo durante la generazione della risposta
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    And ho già inviato una domanda
    And il sistema sta generando la risposta
    When provo a inviare nuovamente una domanda prima del completamento
    Then il sistema impedisce un secondo invio
    And non vengono create risposte duplicate nella chat

  @pending
  Scenario: La risposta mostra fonti strutturate quando disponibili
    Given che sono autenticato
    And che esiste una repository in stato "ready" a cui ho accesso
    And che sono sulla pagina della repository
    When invio nella chat la domanda "Dove viene utilizzata la funzione X?"
    Then la risposta include una fonte con path file e range righe
