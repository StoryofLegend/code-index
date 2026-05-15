import { describe, it, expect } from 'vitest'

import { chatPostBodySchema, lastNonEmptyUserMessage } from '@/lib/server/chat-request'

describe('chatPostBodySchema', () => {
  it('accetta un messaggio utente valido', () => {
    const parsed = chatPostBodySchema.safeParse({
      messages: [{ role: 'user', content: 'Dove è X?' }],
    })
    expect(parsed.success).toBe(true)
  })

  it('rifiuta messaggi vuoti', () => {
    const parsed = chatPostBodySchema.safeParse({
      messages: [],
    })
    expect(parsed.success).toBe(false)
  })

  it('accetta sessionId opzionale', () => {
    const parsed = chatPostBodySchema.safeParse({
      messages: [{ role: 'user', content: 'ciao' }],
      sessionId: '42',
    })
    expect(parsed.success).toBe(true)
  })

  it('estrae l’ultimo messaggio utente non vuoto normalizzato', () => {
    const result = lastNonEmptyUserMessage([
      { role: 'user', content: 'prima' },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: '  Dove è X?  ' },
    ])

    expect(result).toEqual({ content: 'Dove è X?' })
  })

  it('ritorna null se l’ultimo messaggio utente è composto da spazi', () => {
    const result = lastNonEmptyUserMessage([{ role: 'user', content: '   ' }])

    expect(result).toBeNull()
  })
})
