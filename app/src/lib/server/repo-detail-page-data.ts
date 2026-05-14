import type { Message } from 'ai'
import type { Payload } from 'payload'

import type { Repository } from '@/payload-types'

type PersistedChatMessage = { role: 'user' | 'assistant'; content: string }

function isPersistedChatMessage(value: unknown): value is PersistedChatMessage {
  if (!value || typeof value !== 'object') return false
  const m = value as { role?: unknown; content?: unknown }
  return (
    (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string'
  )
}

/**
 * Trasforma i messaggi persistiti su Payload nel formato atteso da `useChat` / `initialMessages`.
 */
export function mapPersistedChatMessagesToInitialMessages(
  repoId: number,
  messages: unknown,
): Message[] {
  if (!Array.isArray(messages)) return []

  return messages.filter(isPersistedChatMessage).map((m, index) => ({
    id: `saved-${repoId}-${index}`,
    role: m.role,
    content: m.content,
  }))
}

/**
 * Carica la repository per la pagina `/repos/[id]`; `null` se assente o id non valido.
 */
export async function loadRepositoryForRepoDetailPage(
  payload: Payload,
  repoIdParam: string,
): Promise<Repository | null> {
  const numericId = Number(repoIdParam)
  if (Number.isNaN(numericId)) {
    return null
  }

  try {
    const doc = await payload.findByID({
      collection: 'repositories',
      id: numericId,
      depth: 0,
      overrideAccess: true,
    })
    return doc as Repository
  } catch {
    return null
  }
}

/**
 * Messaggi iniziali della chat (sessione unica MVP) per utente + repo, o array vuoto.
 */
export async function loadInitialChatMessagesForRepoDetailPage(
  payload: Payload,
  params: { userId: number; repoId: number },
): Promise<Message[]> {
  const { userId, repoId } = params

  const sessions = await payload.find({
    collection: 'chat-sessions',
    where: {
      and: [{ user: { equals: userId } }, { repo: { equals: repoId } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const doc = sessions.docs[0]
  if (!doc?.messages) {
    return []
  }

  return mapPersistedChatMessagesToInitialMessages(repoId, doc.messages)
}
