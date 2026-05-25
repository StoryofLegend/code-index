import { describe, expect, it, vi } from 'vitest'

import { getRepositoryIfUserHasAccess } from '@/lib/server/repo-user-access'

describe('getRepositoryIfUserHasAccess', () => {
  it('ritorna null se la repository non esiste', async () => {
    const payload = {
      findByID: vi.fn(async () => {
        throw new Error('not found')
      }),
    }

    await expect(
      getRepositoryIfUserHasAccess(payload as never, { repoId: '7', userId: 1 }),
    ).resolves.toBeNull()
  })

  it('ritorna null se l utente non e associato alla repository', async () => {
    const payload = {
      findByID: vi.fn(async () => ({ id: 7, users: [{ id: 2 }, 3] })),
    }

    await expect(
      getRepositoryIfUserHasAccess(payload as never, { repoId: '7', userId: 1 }),
    ).resolves.toBeNull()
  })

  it('ritorna la repository se l utente e presente fra relation numeriche o oggetto', async () => {
    const repo = { id: 7, users: [{ id: 1 }, 3] }
    const payload = {
      findByID: vi.fn(async () => repo),
    }

    const result = await getRepositoryIfUserHasAccess(payload as never, {
      repoId: '7',
      userId: 1,
    })

    expect(result).toBe(repo)
    expect(payload.findByID).toHaveBeenCalledWith({
      collection: 'repositories',
      id: '7',
      depth: 0,
      overrideAccess: true,
    })
  })

  it('gestisce repository senza lista utenti', async () => {
    const payload = {
      findByID: vi.fn(async () => ({ id: 7 })),
    }

    await expect(
      getRepositoryIfUserHasAccess(payload as never, { repoId: '7', userId: 1 }),
    ).resolves.toBeNull()
  })
})
