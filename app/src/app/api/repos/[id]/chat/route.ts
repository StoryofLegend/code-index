import { getPayload, type Payload } from 'payload'
import config from '@payload-config'

import {
  chatPostBodySchema,
  lastNonEmptyUserMessage,
  validateStaticAnalysisRequest,
  type ChatPostBody,
} from '@/lib/server/chat-request'

import {
  runStaticAnalysis,
  StaticAnalysisError,
} from '@/lib/server/static-analysis'

import {
  getChatSessionIfUserHasAccess,
  getOrCreateChatSession,
} from '@/lib/server/chat-session'

import { callMcpStaticAnalysis } from '@/lib/server/mcp-static-analysis'

import { getRepositoryIfUserHasAccess } from '@/lib/server/repo-user-access'
import { getAuthSession } from '@/lib/server/auth-session'
import {
  appendSourcesSection,
  RagChatError,
  requestRagChat,
  type RagChatSource,
} from '@/lib/server/rag-chat'
import type { ChatSession, Repository } from '@/payload-types'

type ChatMessageRow = NonNullable<ChatSession['messages']>[number]

const CHAT_SESSIONS_COLLECTION = 'chat-sessions' as const

type ChatPostContext = {
  userId: number
  repoIdParam: string
  repoNumericId: number
  messages: ChatPostBody['messages']
  sessionId?: string | number
  staticAnalysis?: ChatPostBody['staticAnalysis']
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

async function resolveChatPostRequest(
  request: Request,
  params: Promise<{ id: string }>,
): Promise<Response | ChatPostContext> {
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return jsonError('unauthorized', 401, 'Autenticazione richiesta.')
  }

  const userId = Number(session.userId)
  if (Number.isNaN(userId)) {
    return jsonError('unauthorized', 401, 'Autenticazione richiesta.')
  }

  const { id: repoIdParam } = await params
  const repoNumericId = Number(repoIdParam)
  if (Number.isNaN(repoNumericId)) {
    return jsonError('invalid_repo_id', 400, 'Repository non valida.')
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return jsonError('invalid_body', 400, 'Payload JSON non valido.')
  }

  const parsed = chatPostBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    return jsonError('invalid_body', 400, 'Payload chat non valido.')
  }

  const lastInbound = lastNonEmptyUserMessage(parsed.data.messages)
  if (!lastInbound) {
    return jsonError('invalid_question', 400, 'La domanda non può essere vuota.')
  }

  return {
    userId,
    repoIdParam,
    repoNumericId,
    messages: parsed.data.messages,
    sessionId: parsed.data.sessionId,
    staticAnalysis: parsed.data.staticAnalysis,
  }
}

async function requireReadyRepository(
  payload: Payload,
  args: { repoIdParam: string; userId: number },
): Promise<Response | Repository> {
  const repo = await getRepositoryIfUserHasAccess(payload, { repoId: args.repoIdParam, userId: args.userId })
  if (!repo) {
    return jsonError('not_found', 404, 'Repository non trovata.')
  }
  if (repo.status !== 'ready') {
    return Response.json(
      {
        error: 'repository_not_interrogatable',
        message: 'La repository non è ancora interrogabile.',
        status: repo.status,
      },
      { status: 403 },
    )
  }
  return repo
}

async function resolveChatSession(
  payload: Payload,
  resolved: ChatPostContext,
): Promise<Response | ChatSession> {
  if (resolved.sessionId != null) {
    const explicit = await getChatSessionIfUserHasAccess(payload, {
      sessionId: resolved.sessionId,
      userId: resolved.userId,
      repoId: resolved.repoNumericId,
    })
    if (!explicit) {
      return jsonError('chat_session_not_found', 404, 'Sessione chat non trovata.')
    }
    return explicit
  }

  return getOrCreateChatSession(payload, {
    userId: resolved.userId,
    repoId: resolved.repoNumericId,
  })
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

async function appendCompletedExchange(
  payload: Payload,
  chatSessionId: string | number,
  userContent: string,
  assistantText: string,
  sources: RagChatSource[],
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
    { role: 'user', content: userContent },
    {
      role: 'assistant',
      content: assistantText,
      ...(sources.length ? { sources: sources.map((source) => ({ ...source })) } : {}),
    },
  ])
}

function jsonError(error: string, status: number, message: string): Response {
  return Response.json({ error, message }, { status })
}

function ragTimeoutMs(): number {
  const parsed = Number(process.env.RAG_CHAT_TIMEOUT_MS)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60_000
}

function createChatDataStreamResponse(
  text: string,
  sources: RagChatSource[],
  headers: HeadersInit,
): Response {
  const encoder = new TextEncoder()

  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunkText(text, 32)) {
          controller.enqueue(encoder.encode(formatAiDataStreamPart('0', chunk)))
        }
        if (sources.length) {
          controller.enqueue(encoder.encode(formatAiDataStreamPart('2', [{ type: 'sources', sources }])))
          controller.enqueue(encoder.encode(formatAiDataStreamPart('8', [{ sources }])))
        }
        controller.enqueue(
          encoder.encode(
            formatAiDataStreamPart('d', {
              finishReason: 'stop',
              usage: {
                promptTokens: 0,
                completionTokens: Math.max(1, Math.ceil(text.length / 4)),
              },
            }),
          ),
        )
        controller.close()
      },
    }),
    {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'x-vercel-ai-data-stream': 'v1',
        ...headers,
      },
    },
  )
}

function formatAiDataStreamPart(code: string, value: unknown): string {
  return `${code}:${JSON.stringify(value)}\n`
}

function* chunkText(text: string, size: number): Iterable<string> {
  for (let i = 0; i < text.length; i += size) {
    yield text.slice(i, i + size)
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const resolved = await resolveChatPostRequest(request, params)
  if (resolved instanceof Response) {
    return resolved
  }

  // Static Analysis  
  if (resolved.staticAnalysis) {
    const validation = validateStaticAnalysisRequest(resolved.staticAnalysis)
    if (!validation.valid) {
      return Response.json({ error: validation.error }, { status: 422 })
    }

    const payload = await getPayload({ config })
    const repoOrError = await requireReadyRepository(payload, {
      repoIdParam: resolved.repoIdParam,
      userId: resolved.userId,
    })
    if (repoOrError instanceof Response) return repoOrError
  
    try {
      const mcpResult = await callMcpStaticAnalysis({
        repoId: resolved.repoNumericId,
        target: resolved.staticAnalysis.target,
        filePath: resolved.staticAnalysis.filePath,
      })
      if (mcpResult.error) {
        const statusMap: Record<string, number> = {
          repository_not_indexed: 404,
          file_path_required_for_file_target: 422,
          invalid_target: 422,
          pipeline_error: 502,
          enrichment_error: 502,
        }
        return Response.json({ error: mcpResult.error }, { status: statusMap[mcpResult.error] ?? 500 })
      }
      return Response.json(mcpResult, { status: 200 })
    } catch (_err) {
      return Response.json({ error: 'internal_error' }, { status: 500 })
    }  
  
  
  
  }

  const payload = await getPayload({ config })

  const repoOrError = await requireReadyRepository(payload, {
    repoIdParam: resolved.repoIdParam,
    userId: resolved.userId,
  })
  if (repoOrError instanceof Response) {
    return repoOrError
  }

  const ragServiceUrl = process.env.RAG_SERVICE_URL?.trim()
  if (!ragServiceUrl) {
    return jsonError('rag_service_not_configured', 503, 'Il servizio RAG non è configurato.')
  }

  const chatSession = await resolveChatSession(payload, resolved)
  if (chatSession instanceof Response) {
    return chatSession
  }

  const lastInbound = lastNonEmptyUserMessage(resolved.messages)
  if (!lastInbound) {
    return jsonError('invalid_question', 400, 'La domanda non può essere vuota.')
  }

  let ragResult: { answer: string; sources: RagChatSource[] }
  try {
    ragResult = await requestRagChat({
      ragServiceUrl,
      repoId: resolved.repoNumericId,
      messages: resolved.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      timeoutMs: ragTimeoutMs(),
    })
  } catch (error) {
    if (error instanceof RagChatError) {
      return jsonError(error.code, error.status, error.message)
    }
    return jsonError('rag_service_error', 502, 'La generazione della risposta non è riuscita.')
  }

  const chatSessionId = chatSession.id
  const assistantText = appendSourcesSection(ragResult.answer, ragResult.sources)
  await appendCompletedExchange(
    payload,
    chatSessionId,
    lastInbound.content,
    assistantText,
    ragResult.sources,
  )

  return createChatDataStreamResponse(assistantText, ragResult.sources, {
    'x-chat-session-id': String(chatSessionId),
  })
}
