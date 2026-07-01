import type { Message } from 'ai'
import type { Payload } from 'payload'

import type { Repository } from '@/payload-types'
import { getChatSessionIfUserHasAccess } from '@/lib/server/chat-session'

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
  params: { userId: number; repoId: number; chatId: string | null },
): Promise<{messages: Message[]; sessionId: string | undefined }> {
  const { userId, repoId, chatId } = params
    
  // Scenario: chat specifica via query param
  if (chatId) {
    const session = await getChatSessionIfUserHasAccess(payload, {
      sessionId: chatId,
      userId,
      repoId,
    })
    if (!session) return { messages: [], sessionId: undefined }
    return {
      messages: mapPersistedChatMessagesToInitialMessages(repoId, session.messages),
      sessionId: String(session.id),
    }
  }

  // Fallback: prima sessione disponibile (MVP)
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
    return { messages: [], sessionId: undefined }
  }

  return {
    messages: mapPersistedChatMessagesToInitialMessages(repoId, doc.messages),
    sessionId: String(doc.id),
  }
}
