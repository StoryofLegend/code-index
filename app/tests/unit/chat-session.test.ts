import { describe, expect, it, vi } from 'vitest'

import { getChatSessionIfUserHasAccess, getOrCreateChatSession } from '@/lib/server/chat-session'

describe('chat session helpers', () => {
  it('riusa la prima sessione esistente per utente e repository', async () => {
    const existing = { id: 10, user: 1, repo: 2, messages: [] }
    const payload = {
      find: vi.fn(async () => ({ docs: [existing] })),
      create: vi.fn(),
    }

    const result = await getOrCreateChatSession(payload as never, { userId: 1, repoId: 2 })

    expect(result).toBe(existing)
    expect(payload.create).not.toHaveBeenCalled()
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'chat-sessions',
        limit: 1,
        overrideAccess: true,
      }),
    )
  })

  it('crea una sessione quando non esiste ancora', async () => {
    const created = { id: 11, user: 1, repo: 2, messages: [] }
    const payload = {
      find: vi.fn(async () => ({ docs: [] })),
      create: vi.fn(async () => created),
    }

    const result = await getOrCreateChatSession(payload as never, { userId: 1, repoId: 2 })

    expect(result).toBe(created)
    expect(payload.create).toHaveBeenCalledWith({
      collection: 'chat-sessions',
      data: {
        user: 1,
        repo: 2,
        messages: [],
      },
      overrideAccess: true,
    })
  })

  it('ritorna null se la sessione esplicita non esiste', async () => {
    const payload = {
      findByID: vi.fn(async () => {
        throw new Error('not found')
      }),
    }

    await expect(
      getChatSessionIfUserHasAccess(payload as never, {
        sessionId: 'session-1',
        userId: 1,
        repoId: 2,
      }),
    ).resolves.toBeNull()
  })

  it('accetta relation id numeriche o oggetto', async () => {
    const session = { id: 10, user: { id: 1 }, repo: 2, messages: [] }
    const payload = {
      findByID: vi.fn(async () => session),
    }

    const result = await getChatSessionIfUserHasAccess(payload as never, {
      sessionId: 10,
      userId: 1,
      repoId: 2,
    })

    expect(result).toBe(session)
  })

  it('rifiuta sessioni appartenenti ad altri utenti o repository', async () => {
    const payload = {
      findByID: vi.fn(async () => ({ id: 10, user: 99, repo: { id: 2 }, messages: [] })),
    }

    await expect(
      getChatSessionIfUserHasAccess(payload as never, {
        sessionId: 10,
        userId: 1,
        repoId: 2,
      }),
    ).resolves.toBeNull()
  })
})
