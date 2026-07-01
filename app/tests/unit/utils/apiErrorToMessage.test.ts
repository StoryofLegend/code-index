import { describe, it, expect } from 'vitest'
import { apiErrorToMessage } from '@/components/layout/git-url-form'

describe('apiErrorToMessage', () => {
  it("mappa 'invalid_url' al messaggio italiano corretto", () => {
    expect(apiErrorToMessage('invalid_url')).toBe(
      'URL non valido. Usa il formato https://github.com/utente/repo',
    )
  })

  it("mappa 'repository_not_found' al messaggio italiano corretto", () => {
    expect(apiErrorToMessage('repository_not_found')).toBe(
      'Repository non trovata o non pubblica',
    )
  })

  it("mappa 'repository_limit_exceeded' al messaggio italiano corretto", () => {
    expect(apiErrorToMessage('repository_limit_exceeded')).toBe(
      'Hai raggiunto il numero massimo di repository indicizzabili.',
    )
  })

  it("mappa 'repository_size_limit_exceeded' al messaggio italiano corretto", () => {
    expect(apiErrorToMessage('repository_size_limit_exceeded')).toBe(
      'Repository troppo grande per essere indicizzata.',
    )
  })

  it('restituisce il messaggio di fallback per un codice sconosciuto', () => {
    expect(apiErrorToMessage('unknown_error')).toBe("Errore durante l'analisi. Riprova.")
  })

  it('restituisce il messaggio di fallback per stringa vuota', () => {
    expect(apiErrorToMessage('')).toBe("Errore durante l'analisi. Riprova.")
  })

  it("mappa 'invalid_body' al messaggio di fallback", () => {
    expect(apiErrorToMessage('invalid_body')).toBe("Errore durante l'analisi. Riprova.")
  })
})
