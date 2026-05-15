import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'

vi.mock('@/lib/server/auth-session', () => ({
  getAuthSession: vi.fn(),
}))

import { POST } from '@/app/api/repos/[id]/chat/route'
import { getAuthSession } from '@/lib/server/auth-session'

let payload: Payload
let userId: number
let otherUserId: number
const userEmail = `chat-int-${Date.now()}@example.com`
let repoReadyId: number
let repoPendingId: number
let repoNoAccessId: number
const originalRagServiceUrl = process.env.RAG_SERVICE_URL

beforeAll(async () => {
  const payloadConfig = await config
  payload = await getPayload({ config: payloadConfig })

  const user = await payload.create({
    collection: 'users',
    data: { email: userEmail, password: 'Password1' },
    overrideAccess: true,
  })
  userId = user.id

  const otherUser = await payload.create({
    collection: 'users',
    data: { email: `chat-int-other-${Date.now()}@example.com`, password: 'Password1' },
    overrideAccess: true,
  })
  otherUserId = otherUser.id

  const ready = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: 'https://github.com/chat-int/ready',
      owner: 'chat-int',
      name: 'ready',
      status: 'ready',
      progress: 100,
      users: [userId],
      createdBy: userId,
    },
    overrideAccess: true,
  })
  repoReadyId = ready.id

  const pending = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: 'https://github.com/chat-int/pending',
      owner: 'chat-int',
      name: 'pending',
      status: 'pending',
      progress: 0,
      users: [userId],
      createdBy: userId,
    },
    overrideAccess: true,
  })
  repoPendingId = pending.id

  const isolated = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: 'https://github.com/chat-int/isolated',
      owner: 'chat-int',
      name: 'isolated',
      status: 'ready',
      progress: 100,
      users: [otherUserId],
      createdBy: otherUserId,
    },
    overrideAccess: true,
  })
  repoNoAccessId = isolated.id
})

afterAll(async () => {
  await payload.delete({
    collection: 'chat-sessions',
    where: { repo: { in: [repoReadyId, repoPendingId, repoNoAccessId] } },
    overrideAccess: true,
  })
  await payload.delete({ collection: 'repositories', id: repoReadyId, overrideAccess: true }).catch(() => {})
  await payload.delete({ collection: 'repositories', id: repoPendingId, overrideAccess: true }).catch(() => {})
  await payload.delete({ collection: 'repositories', id: repoNoAccessId, overrideAccess: true }).catch(() => {})
  await payload.delete({ collection: 'users', id: userId, overrideAccess: true }).catch(() => {})
  await payload.delete({ collection: 'users', id: otherUserId, overrideAccess: true }).catch(() => {})
})

beforeEach(() => {
  vi.mocked(getAuthSession).mockResolvedValue({
    isAuthenticated: true,
    userId: String(userId),
    email: userEmail,
  })
  process.env.RAG_SERVICE_URL = 'http://rag.test'
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      return new Response(
        [
          'event: token',
          'data: "La funzione X è gestita nel modulo auth."',
          '',
          'event: sources',
          'data: [{"filePath":"src/auth.ts","startLine":10,"endLine":20}]',
          '',
        ].join('\n'),
        {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        },
      )
    }),
  )
})

afterEach(() => {
  process.env.RAG_SERVICE_URL = originalRagServiceUrl
  vi.unstubAllGlobals()
})

function makeChatPost(repoId: number, body: unknown): [Request, { params: Promise<{ id: string }> }] {
  return [
    new Request(`http://localhost:3000/api/repos/${repoId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: String(repoId) }) },
  ]
}

describe('POST /api/repos/[id]/chat', () => {
  it('ritorna 401 se non autenticato', async () => {
    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: false,
      userId: null,
      email: null,
    })
    const [req, ctx] = makeChatPost(repoReadyId, {
      messages: [{ role: 'user', content: 'ciao' }],
    })
    const res = await POST(req, ctx)
    expect(res.status).toBe(401)
  })

  it('ritorna 404 se l’utente non ha accesso alla repository', async () => {
    const [req, ctx] = makeChatPost(repoNoAccessId, {
      messages: [{ role: 'user', content: 'ciao' }],
    })
    const res = await POST(req, ctx)
    expect(res.status).toBe(404)
  })

  it('ritorna 403 se la repository non è in stato ready senza contattare il RAG', async () => {
    const [req, ctx] = makeChatPost(repoPendingId, {
      messages: [{ role: 'user', content: 'ciao' }],
    })
    const res = await POST(req, ctx)
    expect(res.status).toBe(403)
    const json = (await res.json()) as { error?: string }
    expect(json.error).toBe('repository_not_interrogatable')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('ritorna uno stream con header sessione e persiste domanda, risposta e fonti per repository ready', async () => {
    const [req, ctx] = makeChatPost(repoReadyId, {
      messages: [{ role: 'user', content: 'Dove è la funzione X?' }],
    })
    const res = await POST(req, ctx)
    expect(res.ok).toBe(true)
    expect(res.headers.get('x-chat-session-id')).toBeTruthy()
    expect(res.headers.get('content-type') ?? '').toContain('text/plain')

    // Consuma lo stream così `onFinish` persiste su Payload
    await res.text()
    await new Promise((r) => setTimeout(r, 400))

    const session = await payload.find({
      collection: 'chat-sessions',
      where: {
        and: [{ user: { equals: userId } }, { repo: { equals: repoReadyId } }],
      },
      limit: 1,
      overrideAccess: true,
    })
    expect(session.docs.length).toBe(1)
    const messages = session.docs[0].messages ?? []
    expect(messages.at(-2)?.role).toBe('user')
    expect(messages.at(-2)?.content).toBe('Dove è la funzione X?')
    expect(messages.at(-1)?.role).toBe('assistant')
    expect(messages.at(-1)?.content).toContain('La funzione X')
    expect(messages.at(-1)?.sources?.[0]).toMatchObject({
      filePath: 'src/auth.ts',
      startLine: 10,
      endLine: 20,
    })
    expect(fetch).toHaveBeenCalledWith(
      'http://rag.test/chat',
      expect.objectContaining({
        method: 'POST',
      }),
    )
  })

  it('ritorna 400 se la domanda è vuota e non contatta il RAG', async () => {
    const [req, ctx] = makeChatPost(repoReadyId, {
      messages: [{ role: 'user', content: '   ' }],
    })

    const res = await POST(req, ctx)

    expect(res.status).toBe(400)
    const json = (await res.json()) as { error?: string }
    expect(json.error).toBe('invalid_question')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('ritorna errore strutturato se il RAG fallisce e non salva una risposta incompleta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'llm_timeout', message: 'timeout' }, { status: 504 })),
    )
    const [req, ctx] = makeChatPost(repoReadyId, {
      messages: [{ role: 'user', content: 'Domanda che fallisce' }],
    })

    const res = await POST(req, ctx)

    expect(res.status).toBe(504)
    const json = (await res.json()) as { error?: string }
    expect(json.error).toBe('llm_timeout')

    const session = await payload.find({
      collection: 'chat-sessions',
      where: {
        and: [{ user: { equals: userId } }, { repo: { equals: repoReadyId } }],
      },
      limit: 1,
      overrideAccess: true,
    })
    const messages = session.docs[0]?.messages ?? []
    expect(messages.some((m) => m.content === 'Domanda che fallisce')).toBe(false)
  })

  it('rifiuta sessionId appartenente a un altro utente', async () => {
    const otherSession = await payload.create({
      collection: 'chat-sessions',
      data: {
        user: otherUserId,
        repo: repoReadyId,
        messages: [],
      },
      overrideAccess: true,
    })

    const [req, ctx] = makeChatPost(repoReadyId, {
      sessionId: otherSession.id,
      messages: [{ role: 'user', content: 'Dove è la funzione X?' }],
    })

    const res = await POST(req, ctx)

    expect(res.status).toBe(404)
    const json = (await res.json()) as { error?: string }
    expect(json.error).toBe('chat_session_not_found')
    expect(fetch).not.toHaveBeenCalled()
  })
})
