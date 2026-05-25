import { describe, it, expect } from 'vitest'

import {
  chatPostBodySchema,
  lastNonEmptyUserMessage,
  validateStaticAnalysisRequest,
} from '@/lib/server/chat-request'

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

  it('ritorna null se non ci sono messaggi utente', () => {
    const result = lastNonEmptyUserMessage([{ role: 'assistant', content: 'ok' }])

    expect(result).toBeNull()
  })
})

describe('validateStaticAnalysisRequest', () => {
  it('accetta richieste assenti o target repository', () => {
    expect(validateStaticAnalysisRequest(undefined)).toEqual({ valid: true })
    expect(validateStaticAnalysisRequest({ target: 'repo' })).toEqual({ valid: true })
  })

  it('richiede filePath valorizzato per target file', () => {
    expect(validateStaticAnalysisRequest({ target: 'file' })).toEqual({
      valid: false,
      error: 'filePath_required_for_file_target',
    })
    expect(validateStaticAnalysisRequest({ target: 'file', filePath: '   ' })).toEqual({
      valid: false,
      error: 'filePath_required_for_file_target',
    })
  })

  it('accetta target file con path non vuoto', () => {
    expect(validateStaticAnalysisRequest({ target: 'file', filePath: 'src/index.ts' })).toEqual({
      valid: true,
    })
  })
})
