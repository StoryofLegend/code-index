import type { Payload } from 'payload'

import type { ChatSession } from '@/payload-types'

/**
 * MVP: una sola sessione per coppia (userId, repoId). In futuro: rimuovere questo vincolo
 * e usare create + list per più thread per repo.
 */
export async function getOrCreateChatSession(
  payload: Payload,
  params: { userId: number; repoId: number },
): Promise<ChatSession> {
  const { userId, repoId } = params

  const existing = await payload.find({
    collection: 'chat-sessions',
    where: {
      and: [{ user: { equals: userId } }, { repo: { equals: repoId } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const first = existing.docs[0] as ChatSession | undefined
  if (first) {
    return first
  }

  const created = await payload.create({
    collection: 'chat-sessions',
    data: {
      user: userId,
      repo: repoId,
      messages: [],
    },
    overrideAccess: true,
  })

  return created as ChatSession
}

function relationId(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'number') {
    return value.id
  }
  return null
}

/**
 * Verifica che una sessione esplicita appartenga alla coppia (userId, repoId).
 */
export async function getChatSessionIfUserHasAccess(
  payload: Payload,
  params: { sessionId: string | number; userId: number; repoId: number },
): Promise<ChatSession | null> {
  const session = await payload
    .findByID({
      collection: 'chat-sessions',
      id: params.sessionId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!session) return null

  const repoId = relationId(session.repo)
  const userId = relationId(session.user)
  if (repoId !== params.repoId || userId !== params.userId) {
    return null
  }

  return session as ChatSession
}
