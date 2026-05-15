import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'

// Mocks — hoistati da Vitest prima di qualsiasi import
vi.mock('@/lib/server/auth-session', () => ({
  getAuthSession: vi.fn(),
}))

vi.mock('@/utils/gitValidation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/gitValidation')>()
  return {
    ...actual,
    getPublicGitRepositoryMetadata: vi.fn(),
  }
})

import { POST } from '@/app/api/repos/route'
import { DELETE } from '@/app/api/repos/[id]/route'
import { getAuthSession } from '@/lib/server/auth-session'
import { getPublicGitRepositoryMetadata } from '@/utils/gitValidation'

const TEST_URL = 'https://github.com/int-test-owner/int-test-repo'
const TEST_OWNER = 'int-test-owner'
const TEST_NAME = 'int-test-repo'

function makePostRequest(url: string): Request {
  return new Request('http://localhost:3000/api/repos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
}

function makeDeleteRequest(repoId: number): [Request, { params: Promise<{ id: string }> }] {
  return [
    new Request(`http://localhost:3000/api/repos/${repoId}`, { method: 'DELETE' }),
    { params: Promise.resolve({ id: String(repoId) }) },
  ]
}

let payload: Payload
let user1Id: number
let user2Id: number
const user1Email = `repos-int-user1-${Date.now()}@example.com`
const user2Email = `repos-int-user2-${Date.now()}@example.com`
const createdRepoIds: number[] = []
const originalRagServiceUrl = process.env.RAG_SERVICE_URL
const originalIndexMaxRepositoriesPerUser = process.env.INDEX_MAX_REPOSITORIES_PER_USER
const originalIndexMaxRepositorySizeKb = process.env.INDEX_MAX_REPOSITORY_SIZE_KB
const fetchMock = vi.fn()

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name]
    return
  }

  process.env[name] = value
}

beforeAll(async () => {
  const payloadConfig = await config
  payload = await getPayload({ config: payloadConfig })

  const u1 = await payload.create({
    collection: 'users',
    data: { email: user1Email, password: 'Password1' },
  })
  const u2 = await payload.create({
    collection: 'users',
    data: { email: user2Email, password: 'Password1' },
  })
  user1Id = u1.id
  user2Id = u2.id
})

beforeEach(() => {
  vi.mocked(getAuthSession).mockResolvedValue({
    isAuthenticated: true,
    userId: String(user1Id),
    email: user1Email,
  })
  vi.mocked(getPublicGitRepositoryMetadata).mockResolvedValue({ isPublic: true, sizeKb: 100 })
  process.env.RAG_SERVICE_URL = 'http://localhost:8000'
  delete process.env.INDEX_MAX_REPOSITORIES_PER_USER
  delete process.env.INDEX_MAX_REPOSITORY_SIZE_KB
  fetchMock.mockClear()
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(async () => {
  // Elimina le repo create durante il test
  for (const id of createdRepoIds.splice(0)) {
    try {
      await payload.delete({ collection: 'repositories', id, overrideAccess: true })
    } catch {
      // Già eliminata dal test stesso (es. test DELETE)
    }
  }
  vi.unstubAllGlobals()
})

afterAll(async () => {
  await payload.delete({ collection: 'users', where: { email: { equals: user1Email } } })
  await payload.delete({ collection: 'users', where: { email: { equals: user2Email } } })
  restoreEnv('RAG_SERVICE_URL', originalRagServiceUrl)
  restoreEnv('INDEX_MAX_REPOSITORIES_PER_USER', originalIndexMaxRepositoriesPerUser)
  restoreEnv('INDEX_MAX_REPOSITORY_SIZE_KB', originalIndexMaxRepositorySizeKb)
})

// ─── POST /api/repos ──────────────────────────────────────────────────────────

describe('POST /api/repos', () => {
  it('ritorna 401 se la sessione non è autenticata', async () => {
    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: false,
      userId: null,
      email: null,
    })

    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(401)
  })

  it('ritorna 400 per URL non valido (non è un URL Git)', async () => {
    const res = await POST(makePostRequest('non-un-url'))
    expect(res.status).toBe(400)
    expect((await res.json() as Record<string, string>).error).toBe('invalid_url')
  })

  it('ritorna 400 se il repository non è pubblico o raggiungibile', async () => {
    vi.mocked(getPublicGitRepositoryMetadata).mockResolvedValueOnce({ isPublic: false })

    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(400)
    expect((await res.json() as Record<string, string>).error).toBe('repository_not_found')
  })

  it('ritorna 400 se la repository supera la dimensione massima configurata', async () => {
    process.env.INDEX_MAX_REPOSITORY_SIZE_KB = '50'
    vi.mocked(getPublicGitRepositoryMetadata).mockResolvedValueOnce({
      isPublic: true,
      sizeKb: 51,
    })

    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(400)
    expect((await res.json() as Record<string, string>).error).toBe(
      'repository_size_limit_exceeded',
    )
    expect(fetchMock).toHaveBeenCalledTimes(0)

    const created = await payload.find({
      collection: 'repositories',
      where: {
        and: [{ owner: { equals: TEST_OWNER } }, { name: { equals: TEST_NAME } }],
      },
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
    expect(created.totalDocs).toBe(0)
  })

  it('ritorna 400 se l\'utente ha raggiunto il limite di repository indicizzabili', async () => {
    process.env.INDEX_MAX_REPOSITORIES_PER_USER = '1'
    const existingRepo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/int-test-owner/already-indexed',
        owner: TEST_OWNER,
        name: 'already-indexed',
        status: 'ready',
        progress: 100,
        users: [user1Id],
        createdBy: user1Id,
      },
      overrideAccess: true,
    })
    createdRepoIds.push(existingRepo.id)

    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(400)
    expect((await res.json() as Record<string, string>).error).toBe(
      'repository_limit_exceeded',
    )
    expect(fetchMock).toHaveBeenCalledTimes(0)
  })

  it('ritorna 201 e crea il documento per una repo nuova', async () => {
    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(201)

    const body = (await res.json()) as { id: number; owner: string; name: string; status: string }
    expect(body.owner).toBe(TEST_OWNER)
    expect(body.name).toBe(TEST_NAME)
    expect(body.status).toBe('pending')

    createdRepoIds.push(body.id)

    // Verifica che il documento esista su Payload con i dati corretti
    const repo = await payload.findByID({
      collection: 'repositories',
      id: body.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(repo.status).toBe('pending')
    expect(repo.users).toContain(user1Id)
    expect(repo.createdBy).toBe(user1Id)
    expect((repo as { indexRunId?: string }).indexRunId).toBeDefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8000/index',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('ritorna 200 se la repo esiste già, aggiunge l\'utente a users una sola volta', async () => {
    // Prima chiamata: crea la repo
    const res1 = await POST(makePostRequest(TEST_URL))
    expect(res1.status).toBe(201)
    const body1 = (await res1.json()) as { id: number }
    createdRepoIds.push(body1.id)

    // Seconda chiamata: stessa repo, stesso utente
    fetchMock.mockClear()
    const res2 = await POST(makePostRequest(TEST_URL))
    expect(res2.status).toBe(200)

    // L'utente deve comparire una sola volta nell'array users
    const repo = await payload.findByID({
      collection: 'repositories',
      id: body1.id,
      depth: 0,
      overrideAccess: true,
    })
    const userIds = (repo.users as number[])
    expect(userIds.filter((id) => id === user1Id)).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(0)
  })

  it('ritorna 200 e aggiunge l\'utente alla repo esistente di un altro utente', async () => {
    // User1 crea la repo
    const res1 = await POST(makePostRequest(TEST_URL))
    expect(res1.status).toBe(201)
    const body1 = (await res1.json()) as { id: number }
    createdRepoIds.push(body1.id)

    // User2 effettua la stessa richiesta
    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: true,
      userId: String(user2Id),
      email: user2Email,
    })
    fetchMock.mockClear()
    const res2 = await POST(makePostRequest(TEST_URL))
    expect(res2.status).toBe(200)

    // Entrambi gli utenti devono essere in users
    const repo = await payload.findByID({
      collection: 'repositories',
      id: body1.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(repo.users).toContain(user1Id)
    expect(repo.users).toContain(user2Id)
    expect(fetchMock).toHaveBeenCalledTimes(0)
  })

  it('non rilancia indexing quando un secondo utente richiede la stessa repo ancora in indicizzazione', async () => {
    const res1 = await POST(makePostRequest(TEST_URL))
    expect(res1.status).toBe(201)
    const body1 = (await res1.json()) as { id: number }
    createdRepoIds.push(body1.id)

    fetchMock.mockClear()
    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: true,
      userId: String(user2Id),
      email: user2Email,
    })
    const res2 = await POST(makePostRequest(TEST_URL))
    expect(res2.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(0)
  })

  it('rilancia indexing quando la run precedente è stale (lease / max duration)', async () => {
    const res1 = await POST(makePostRequest(TEST_URL))
    expect(res1.status).toBe(201)
    const body1 = (await res1.json()) as { id: number; indexRunId: string }
    createdRepoIds.push(body1.id)
    expect(body1.indexRunId).toBeDefined()

    await payload.update({
      collection: 'repositories',
      id: body1.id,
      data: {
        indexStartedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        indexLeaseUntil: new Date(Date.now() - 1000).toISOString(),
      },
      overrideAccess: true,
    })

    fetchMock.mockClear()
    const res2 = await POST(makePostRequest(TEST_URL))
    expect(res2.status).toBe(200)
    const body2 = (await res2.json()) as { indexRunId?: string }
    expect(body2.indexRunId).toBeDefined()
    expect(body2.indexRunId).not.toBe(body1.indexRunId)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('non rilancia indexing per repo esistente ready anche con utente diverso', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: TEST_URL,
        owner: TEST_OWNER,
        name: TEST_NAME,
        status: 'ready',
        progress: 100,
        users: [user1Id],
        createdBy: user1Id,
      },
      overrideAccess: true,
    })
    createdRepoIds.push(repo.id)

    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: true,
      userId: String(user2Id),
      email: user2Email,
    })

    const res = await POST(makePostRequest(TEST_URL))
    expect(res.status).toBe(200)

    const updated = await payload.findByID({
      collection: 'repositories',
      id: repo.id,
      depth: 0,
      overrideAccess: true,
    })

    expect(updated.status).toBe('ready')
    expect(updated.users).toContain(user1Id)
    expect(updated.users).toContain(user2Id)
    expect(fetchMock).toHaveBeenCalledTimes(0)
  })
})

// ─── DELETE /api/repos/[id] ───────────────────────────────────────────────────

describe('DELETE /api/repos/[id]', () => {
  it('ritorna 401 se la sessione non è autenticata', async () => {
    vi.mocked(getAuthSession).mockResolvedValueOnce({
      isAuthenticated: false,
      userId: null,
      email: null,
    })

    const [req, ctx] = makeDeleteRequest(9999)
    const res = await DELETE(req, ctx)
    expect(res.status).toBe(401)
  })

  it('ritorna 404 per una repo che non esiste', async () => {
    const [req, ctx] = makeDeleteRequest(9999999)
    const res = await DELETE(req, ctx)
    expect(res.status).toBe(404)
  })

  it('ritorna 404 se l\'utente non è nella lista users', async () => {
    // Crea la repo con solo user2
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: TEST_URL,
        owner: TEST_OWNER,
        name: TEST_NAME,
        status: 'ready',
        users: [user2Id],
        createdBy: user2Id,
      },
      overrideAccess: true,
    })
    createdRepoIds.push(repo.id)

    // User1 tenta di rimuoverla dal proprio profilo
    const [req, ctx] = makeDeleteRequest(repo.id)
    const res = await DELETE(req, ctx)
    expect(res.status).toBe(404)
  })

  it('ritorna 204 e rimuove l\'utente dalla lista senza eliminare il documento', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: TEST_URL,
        owner: TEST_OWNER,
        name: TEST_NAME,
        status: 'ready',
        users: [user1Id],
        createdBy: user1Id,
      },
      overrideAccess: true,
    })
    createdRepoIds.push(repo.id)

    const [req, ctx] = makeDeleteRequest(repo.id)
    const res = await DELETE(req, ctx)
    expect(res.status).toBe(204)

    // Il documento esiste ancora
    const updated = await payload.findByID({
      collection: 'repositories',
      id: repo.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(updated).toBeDefined()
    expect(updated.users).not.toContain(user1Id)
  })

  it('con due utenti: rimuove solo l\'utente corrente, l\'altro rimane', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: TEST_URL,
        owner: TEST_OWNER,
        name: TEST_NAME,
        status: 'ready',
        users: [user1Id, user2Id],
        createdBy: user1Id,
      },
      overrideAccess: true,
    })
    createdRepoIds.push(repo.id)

    const [req, ctx] = makeDeleteRequest(repo.id)
    const res = await DELETE(req, ctx)
    expect(res.status).toBe(204)

    const updated = await payload.findByID({
      collection: 'repositories',
      id: repo.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(updated.users).not.toContain(user1Id)
    expect(updated.users).toContain(user2Id)
  })
})
