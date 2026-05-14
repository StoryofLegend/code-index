import { convertToCoreMessages, simulateReadableStream, streamText } from 'ai'
import { MockLanguageModelV1 } from 'ai/test'

import { getPayload, type Payload } from 'payload'
import config from '@payload-config'

import { chatPostBodySchema, type ChatPostBody } from '@/lib/server/chat-request'

import { getOrCreateChatSession } from '@/lib/server/chat-session'
import { getRepositoryIfUserHasAccess } from '@/lib/server/repo-user-access'
import { getAuthSession } from '@/lib/server/auth-session'
import type { ChatSession, Repository } from '@/payload-types'

type ChatMessageRow = NonNullable<ChatSession['messages']>[number]

const CHAT_SESSIONS_COLLECTION = 'chat-sessions' as const

type ChatPostContext = {
  userId: number
  repoIdParam: string
  repoNumericId: number
  messages: ChatPostBody['messages']
}

function normalizeStoredChatMessages(raw: ChatSession['messages'] | null | undefined): ChatMessageRow[] {
  return (raw ?? [])
    .filter((m): m is ChatMessageRow => Boolean(m?.role && m?.content != null))
    .map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.sources?.length ? { sources: m.sources } : {}),
    }))
}

function lastUserMessageFromPayload(messages: ChatPostBody['messages']): { content: string } | undefined {
  return messages.filter((m) => m.role === 'user').at(-1)
}

function sessionAlreadyEndsWithSameUserMessage(rows: ChatMessageRow[], userContent: string): boolean {
  if (rows.length === 0) return false
  const last = rows[rows.length - 1]
  return last?.role === 'user' && last?.content === userContent
}

async function resolveChatPostRequest(
  request: Request,
  params: Promise<{ id: string }>,
): Promise<Response | ChatPostContext> {
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const userId = Number(session.userId)
  if (Number.isNaN(userId)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { id: repoIdParam } = await params
  const repoNumericId = Number(repoIdParam)
  if (Number.isNaN(repoNumericId)) {
    return Response.json({ error: 'invalid_repo_id' }, { status: 400 })
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return Response.json({ error: 'invalid_body' }, { status: 400 })
  }

  const parsed = chatPostBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    return Response.json({ error: 'invalid_body' }, { status: 400 })
  }

  return {
    userId,
    repoIdParam,
    repoNumericId,
    messages: parsed.data.messages,
  }
}

async function requireReadyRepository(
  payload: Payload,
  args: { repoIdParam: string; userId: number },
): Promise<Response | Repository> {
  const repo = await getRepositoryIfUserHasAccess(payload, { repoId: args.repoIdParam, userId: args.userId })
  if (!repo) {
    return Response.json({ error: 'not_found' }, { status: 404 })
  }
  if (repo.status !== 'ready') {
    return Response.json({ error: 'repository_not_interrogatable', status: repo.status }, { status: 403 })
  }
  return repo
}

async function updateChatSessionMessages(
  payload: Payload,
  chatSessionId: string | number,
  messages: ChatMessageRow[],
): Promise<void> {
  await payload.update({
    collection: CHAT_SESSIONS_COLLECTION,
    id: chatSessionId,
    data: { messages },
    overrideAccess: true,
  })
}

async function appendUserTurnIfNeeded(
  payload: Payload,
  chatSessionId: string | number,
  existingRows: ChatMessageRow[],
  userContent: string,
): Promise<void> {
  if (sessionAlreadyEndsWithSameUserMessage(existingRows, userContent)) {
    return
  }
  await updateChatSessionMessages(payload, chatSessionId, [...existingRows, { role: 'user' as const, content: userContent }])
}

async function appendAssistantTurnAfterStream(
  payload: Payload,
  chatSessionId: string | number,
  assistantText: string,
): Promise<void> {
  const fresh = await payload.findByID({
    collection: CHAT_SESSIONS_COLLECTION,
    id: chatSessionId,
    depth: 0,
    overrideAccess: true,
  })
  const prior = normalizeStoredChatMessages(fresh.messages)
  await updateChatSessionMessages(payload, chatSessionId, [
    ...prior,
    {
      role: 'assistant',
      content: assistantText,
      sources: STUB_SOURCES.map((s) => ({ ...s })),
    },
  ])
}

const STUB_SOURCES = [
  { filePath: 'src/lib/example.ts', startLine: 10, endLine: 25 },
] as const

function buildStubAssistantText(): string {
  const lines = STUB_SOURCES.map((s) => `- \`${s.filePath}\` righe ${s.startLine}-${s.endLine}`).join('\n')
  return [
    'Questa è una **risposta simulata** dal server Next.js.',
    'Quando il RAG service sarà disponibile, qui verrà eseguito il retrieval sui chunk e la generazione reale.',
    '',
    '**Fonti (esempio)**',
    lines,
  ].join('\n')
}

/**
 * TODO(RAG): sostituire lo stream simulato (`MockLanguageModelV1` + testo fittizio) con:
 * 1. `fetch(`${process.env.RAG_SERVICE_URL}/chat`, { method: 'POST', body: JSON.stringify({ repo_id, messages }) })`
 * 2. Proxy dello stream SSE dal RAG verso il browser (stesso formato data stream AI SDK, oppure adattamento chunk-per-chunk).
 * 3. In ascolto dell'evento finale `sources` dal RAG ([docs/api-contracts.md]) e merge nel messaggio assistant persistito su Payload.
 */
function createStubLanguageModel() {
  const text = buildStubAssistantText()
  const chunkSize = 24
  const chunks: Array<
    | { type: 'text-delta'; textDelta: string }
    | {
        type: 'finish'
        finishReason: 'stop'
        usage: { promptTokens: number; completionTokens: number }
      }
  > = []
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push({ type: 'text-delta', textDelta: text.slice(i, i + chunkSize) })
  }
  chunks.push({
    type: 'finish',
    finishReason: 'stop',
    usage: { promptTokens: 1, completionTokens: Math.max(1, Math.ceil(text.length / 4)) },
  })

  return new MockLanguageModelV1({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunkDelayInMs: 8,
        chunks,
      }),
      rawCall: { rawPrompt: {}, rawSettings: {} },
    }),
  })
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const resolved = await resolveChatPostRequest(request, params)
  if (resolved instanceof Response) {
    return resolved
  }

  const payload = await getPayload({ config })

  const repoOrError = await requireReadyRepository(payload, {
    repoIdParam: resolved.repoIdParam,
    userId: resolved.userId,
  })
  if (repoOrError instanceof Response) {
    return repoOrError
  }

  const chatSession = await getOrCreateChatSession(payload, {
    userId: resolved.userId,
    repoId: resolved.repoNumericId,
  })

  const lastInbound = lastUserMessageFromPayload(resolved.messages)
  if (!lastInbound) {
    return Response.json({ error: 'missing_user_message' }, { status: 400 })
  }

  const storedMessages = normalizeStoredChatMessages(chatSession.messages)
  await appendUserTurnIfNeeded(payload, chatSession.id, storedMessages, lastInbound.content)

  const coreMessages = convertToCoreMessages(
    resolved.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  )

  const chatSessionId = chatSession.id
  const result = streamText({
    model: createStubLanguageModel(),
    messages: coreMessages,
    async onFinish({ text }) {
      await appendAssistantTurnAfterStream(payload, chatSessionId, text)
    },
  })

  return result.toDataStreamResponse({
    headers: {
      'x-chat-session-id': String(chatSessionId),
    },
  })
}
