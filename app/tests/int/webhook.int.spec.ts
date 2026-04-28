import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'

import { POST } from '@/app/api/internal/webhook/route'

const WEBHOOK_SECRET = 'test-webhook-secret-int'
const WEBHOOK_INT_RUN_ID = 'webhook-int-run'

function makeRequest(body: unknown, secret?: string): Request {
  return new Request('http://localhost:3000/api/internal/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(secret !== undefined ? { 'x-webhook-secret': secret } : {}),
    },
    body: JSON.stringify(body),
  })
}

let payload: Payload
let testRepoId: number

beforeAll(async () => {
  process.env.WEBHOOK_SECRET = WEBHOOK_SECRET

  const payloadConfig = await config
  payload = await getPayload({ config: payloadConfig })

  const repo = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: 'https://github.com/webhook-test/repo',
      owner: 'webhook-test',
      name: 'repo',
      status: 'pending',
      progress: 0,
      indexRunId: WEBHOOK_INT_RUN_ID,
    },
    overrideAccess: true,
  })

  testRepoId = repo.id
})

afterAll(async () => {
  await payload.delete({
    collection: 'repositories',
    id: testRepoId,
    overrideAccess: true,
  })

  delete process.env.WEBHOOK_SECRET
})

describe('POST /api/internal/webhook', () => {
  describe('autenticazione', () => {
    it('ritorna 401 se il secret è assente', async () => {
      const res = await POST(makeRequest({ repo_id: testRepoId, status: 'cloning' }))
      expect(res.status).toBe(401)
    })

    it('ritorna 401 se il secret è errato', async () => {
      const res = await POST(makeRequest({ repo_id: testRepoId, status: 'cloning' }, 'wrong-secret'))
      expect(res.status).toBe(401)
    })
  })

  describe('validazione body', () => {
    it('ritorna 400 per body non JSON', async () => {
      const req = new Request('http://localhost:3000/api/internal/webhook', {
        method: 'POST',
        headers: { 'x-webhook-secret': WEBHOOK_SECRET },
        body: 'not-json',
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
    })

    it('ritorna 400 se manca repo_id', async () => {
      const res = await POST(makeRequest({ status: 'cloning' }, WEBHOOK_SECRET))
      expect(res.status).toBe(400)
    })

    it('ritorna 400 per status non valido (pending non è nel contratto)', async () => {
      const res = await POST(makeRequest({ repo_id: testRepoId, status: 'pending' }, WEBHOOK_SECRET))
      expect(res.status).toBe(400)
    })

    it('ritorna 400 per status arbitrario', async () => {
      const res = await POST(makeRequest({ repo_id: testRepoId, status: 'foobar' }, WEBHOOK_SECRET))
      expect(res.status).toBe(400)
    })
  })

  describe('aggiornamento stato', () => {
    it('status "cloning" — aggiorna status e progress', async () => {
      const res = await POST(
        makeRequest(
          {
            repo_id: testRepoId,
            status: 'cloning',
            progress: 0,
            index_run_id: WEBHOOK_INT_RUN_ID,
          },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true })

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('cloning')
      expect(repo.progress).toBe(0)
    })

    it('ignora update se index_run_id non corrisponde (evento run obsoleto)', async () => {
      const res = await POST(
        makeRequest(
          {
            repo_id: testRepoId,
            status: 'embedding',
            progress: 50,
            index_run_id: 'wrong-run-id',
          },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, ignored: true })

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('cloning')
    })

    it('status "summarizing" — salva commitId', async () => {
      const res = await POST(
        makeRequest(
          {
            repo_id: testRepoId,
            status: 'summarizing',
            commit_id: 'a1b2c3d4e5f6',
            index_run_id: WEBHOOK_INT_RUN_ID,
          },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('summarizing')
      expect(repo.commitId).toBe('a1b2c3d4e5f6')
    })

    it('status "embedding" con summary — salva summary', async () => {
      const summary = {
        description: 'Test repo',
        languages: ['TypeScript'],
        entryPoints: ['src/index.ts'],
        keyDependencies: ['express'],
        architecture: 'MVC',
        folderStructure: 'src/',
      }

      const res = await POST(
        makeRequest(
          { repo_id: testRepoId, status: 'embedding', summary, index_run_id: WEBHOOK_INT_RUN_ID },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('embedding')
      expect(repo.summary).toEqual(summary)
    })

    it('status "embedding" senza summary — aggiorna solo progress', async () => {
      const res = await POST(
        makeRequest(
          {
            repo_id: testRepoId,
            status: 'embedding',
            progress: 65,
            index_run_id: WEBHOOK_INT_RUN_ID,
          },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('embedding')
      expect(repo.progress).toBe(65)
    })

    it('status "error" — salva errorMessage', async () => {
      const res = await POST(
        makeRequest(
          {
            repo_id: testRepoId,
            status: 'error',
            error_message: 'Clone failed: timeout',
            index_run_id: WEBHOOK_INT_RUN_ID,
          },
          WEBHOOK_SECRET,
        ),
      )
      expect(res.status).toBe(200)

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('error')
      expect(repo.errorMessage).toBe('Clone failed: timeout')
    })

    it('status "ready" — imposta status a ready (doc senza indexRunId dopo error)', async () => {
      const res = await POST(
        makeRequest({ repo_id: testRepoId, status: 'ready', progress: 100 }, WEBHOOK_SECRET),
      )
      expect(res.status).toBe(200)

      const repo = await payload.findByID({
        collection: 'repositories',
        id: testRepoId,
        overrideAccess: true,
      })
      expect(repo.status).toBe('ready')
      expect(repo.progress).toBe(100)
    })
  })
})
