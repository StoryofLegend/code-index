import { describe, it, expect } from 'vitest'

import { chatPostBodySchema } from '@/lib/server/chat-request'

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
})
