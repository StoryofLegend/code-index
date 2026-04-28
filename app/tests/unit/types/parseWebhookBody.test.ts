import { describe, it, expect } from 'vitest'
import { parseWebhookBody } from '@/types/api'

describe('parseWebhookBody', () => {
  describe('rifiuta input non validi', () => {
    it('ritorna null per null', () => {
      expect(parseWebhookBody(null)).toBeNull()
    })

    it('ritorna null per una stringa', () => {
      expect(parseWebhookBody('cloning')).toBeNull()
    })

    it('ritorna null per un numero', () => {
      expect(parseWebhookBody(42)).toBeNull()
    })

    it('ritorna null per un array', () => {
      expect(parseWebhookBody([])).toBeNull()
    })

    it('ritorna null se manca repo_id', () => {
      expect(parseWebhookBody({ status: 'cloning' })).toBeNull()
    })

    it('ritorna null se manca status', () => {
      expect(parseWebhookBody({ repo_id: 1 })).toBeNull()
    })

    it('ritorna null per status "pending" (non nel contratto)', () => {
      expect(parseWebhookBody({ repo_id: 1, status: 'pending' })).toBeNull()
    })

    it('ritorna null per status arbitrario', () => {
      expect(parseWebhookBody({ repo_id: 1, status: 'foobar' })).toBeNull()
    })
  })

  describe('accetta tutti gli status validi', () => {
    const validStatuses = ['cloning', 'summarizing', 'embedding', 'ready', 'error'] as const

    for (const status of validStatuses) {
      it(`accetta status "${status}"`, () => {
        const result = parseWebhookBody({ repo_id: 1, status })
        expect(result).not.toBeNull()
        expect(result?.status).toBe(status)
      })
    }
  })

  describe('campi base', () => {
    it('accetta repo_id stringa', () => {
      const result = parseWebhookBody({ repo_id: 'abc-123', status: 'cloning' })
      expect(result?.repo_id).toBe('abc-123')
    })

    it('accetta repo_id numero', () => {
      const result = parseWebhookBody({ repo_id: 42, status: 'cloning' })
      expect(result?.repo_id).toBe(42)
    })

    it('imposta progress a 0 se assente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'cloning' })
      expect(result?.progress).toBe(0)
    })

    it('preserva progress se presente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'embedding', progress: 47 })
      expect(result?.progress).toBe(47)
    })
  })

  describe('campi opzionali', () => {
    it('include commit_id se presente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'summarizing', commit_id: 'a1b2c3d4' })
      expect(result?.commit_id).toBe('a1b2c3d4')
    })

    it('commit_id è undefined se assente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'cloning' })
      expect(result?.commit_id).toBeUndefined()
    })

    it('include summary se presente', () => {
      const summary = { description: 'test repo', languages: ['TypeScript', 'Python'] }
      const result = parseWebhookBody({ repo_id: 1, status: 'embedding', summary })
      expect(result?.summary).toEqual(summary)
    })

    it('summary è undefined se assente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'embedding' })
      expect(result?.summary).toBeUndefined()
    })

    it('summary non-oggetto viene ignorato', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'embedding', summary: 'stringa-non-valida' })
      expect(result?.summary).toBeUndefined()
    })

    it('include error_message se presente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'error', error_message: 'clone failed' })
      expect(result?.error_message).toBe('clone failed')
    })

    it('error_message è undefined se assente', () => {
      const result = parseWebhookBody({ repo_id: 1, status: 'error' })
      expect(result?.error_message).toBeUndefined()
    })
  })
})
