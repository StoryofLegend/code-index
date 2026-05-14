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
