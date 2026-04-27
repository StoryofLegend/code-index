import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'

import { GET } from '@/app/api/repos/[id]/progress/route'

async function readFirstSseEvent(response: Response): Promise<Record<string, unknown>> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const match = buffer.match(/data: (.+)\n/)
    if (match) {
      reader.cancel()
      return JSON.parse(match[1]) as Record<string, unknown>
    }
  }

  throw new Error('Nessun evento SSE ricevuto')
}

async function isStreamClosed(response: Response): Promise<boolean> {
  const reader = response.body!.getReader()
  try {
    while (true) {
      const { done } = await reader.read()
      if (done) return true
    }
  } finally {
    reader.releaseLock()
  }
}

function makeGetRequest(repoId: number): [Request, { params: Promise<{ id: string }> }] {
  return [
    new Request(`http://localhost:3000/api/repos/${repoId}/progress`, { method: 'GET' }),
    { params: Promise.resolve({ id: String(repoId) }) },
  ]
}

const TEST_SUMMARY = {
  description: 'Una repository di test',
  languages: ['TypeScript', 'Python'],
  entryPoints: ['src/index.ts'],
  keyDependencies: ['payload', 'next'],
  architecture: 'Monolite modulare',
  folderStructure: 'src/\n  app/\n  components/',
}

let payload: Payload
let baseRepoId: number

beforeAll(async () => {
  const payloadConfig = await config
  payload = await getPayload({ config: payloadConfig })

  const repo = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: 'https://github.com/progress-test/repo',
      owner: 'progress-test',
      name: 'repo',
      status: 'pending',
      progress: 0,
    },
    overrideAccess: true,
  })
  baseRepoId = repo.id
})

afterAll(async () => {
  await payload.delete({
    collection: 'repositories',
    id: baseRepoId,
    overrideAccess: true,
  })
})

describe('GET /api/repos/[id]/progress (SSE)', () => {
  it('il primo evento include il campo summary quando disponibile', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/progress-test/with-summary',
        owner: 'progress-test',
        name: 'with-summary',
        status: 'embedding',
        progress: 50,
        summary: TEST_SUMMARY,
      },
      overrideAccess: true,
    })

    try {
      const [req, ctx] = makeGetRequest(repo.id)
      const res = await GET(req, ctx)
      const event = await readFirstSseEvent(res)

      expect(event.status).toBe('embedding')
      expect(event.progress).toBe(50)
      expect(event.summary).toEqual(TEST_SUMMARY)
    } finally {
      await payload.delete({ collection: 'repositories', id: repo.id, overrideAccess: true })
    }
  })

  it('il primo evento include errorMessage quando presente', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/progress-test/with-error',
        owner: 'progress-test',
        name: 'with-error',
        status: 'error',
        progress: 0,
        errorMessage: 'Clone failed: timeout',
      },
      overrideAccess: true,
    })

    try {
      const [req, ctx] = makeGetRequest(repo.id)
      const res = await GET(req, ctx)
      const event = await readFirstSseEvent(res)

      expect(event.status).toBe('error')
      expect(event.errorMessage).toBe('Clone failed: timeout')
    } finally {
      await payload.delete({ collection: 'repositories', id: repo.id, overrideAccess: true })
    }
  })

  it("lo stream si chiude immediatamente dopo il primo evento per status 'ready'", async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/progress-test/ready',
        owner: 'progress-test',
        name: 'ready',
        status: 'ready',
        progress: 100,
        summary: TEST_SUMMARY,
      },
      overrideAccess: true,
    })

    try {
      const [req, ctx] = makeGetRequest(repo.id)
      const res = await GET(req, ctx)
      const closed = await isStreamClosed(res)
      expect(closed).toBe(true)
    } finally {
      await payload.delete({ collection: 'repositories', id: repo.id, overrideAccess: true })
    }
  })

  it("lo stream si chiude immediatamente dopo il primo evento per status 'error'", async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/progress-test/errored',
        owner: 'progress-test',
        name: 'errored',
        status: 'error',
        progress: 0,
        errorMessage: 'Pipeline failed',
      },
      overrideAccess: true,
    })

    try {
      const [req, ctx] = makeGetRequest(repo.id)
      const res = await GET(req, ctx)
      const closed = await isStreamClosed(res)
      expect(closed).toBe(true)
    } finally {
      await payload.delete({ collection: 'repositories', id: repo.id, overrideAccess: true })
    }
  })

  it('primo evento non contiene summary se non è ancora disponibile', async () => {
    const repo = await payload.create({
      collection: 'repositories',
      data: {
        githubUrl: 'https://github.com/progress-test/no-summary',
        owner: 'progress-test',
        name: 'no-summary',
        status: 'cloning',
        progress: 0,
      },
      overrideAccess: true,
    })

    try {
      const [req, ctx] = makeGetRequest(repo.id)
      const res = await GET(req, ctx)
      const event = await readFirstSseEvent(res)

      expect(event.status).toBe('cloning')
      expect(event.progress).toBe(0)
      expect(event.summary).toBeUndefined()
      expect(event.errorMessage).toBeUndefined()
    } finally {
      await payload.delete({ collection: 'repositories', id: repo.id, overrideAccess: true })
    }
  })
})
