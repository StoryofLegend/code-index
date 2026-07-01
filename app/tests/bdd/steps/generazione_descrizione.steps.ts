import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

const TEST_SUMMARY = {
  description:
    'Scopo generale: piattaforma per indicizzare codice sorgente e interrogarlo con una chat contestuale.',
  languages: ['TypeScript', 'Python'],
  entryPoints: ['src/app/(frontend)/repos/[id]/page.tsx'],
  keyDependencies: ['next', 'payload', 'chromadb'],
  architecture: 'Architettura modulare con frontend Next.js, CMS Payload e servizio RAG separato.',
  folderStructure: 'Componenti principali: app/src/components, app/src/app/api, rag/src/codeindex_rag.',
}

type DescriptionWorld = PlaywrightWorld & {
  descriptionRepoId?: number
  initialSummary?: unknown
  initialUpdatedAt?: string
}

function uniqueEmail(): string {
  return `description-bdd-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function registerAndLogin(world: PlaywrightWorld): Promise<number> {
  const email = uniqueEmail()
  const password = 'Password1'

  let createOk = false
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const createRes = await world.context.request.post(`${world.baseURL}/api/users`, {
      data: { email, password },
    })
    createOk = createRes.ok()
    if (createOk) break
    await wait(attempt * 500)
  }
  expect(createOk).toBe(true)

  const loginRes = await world.context.request.post(`${world.baseURL}/api/users/login`, {
    data: { email, password },
  })
  expect(loginRes.ok()).toBe(true)

  const meRes = await world.context.request.get(`${world.baseURL}/api/users/me`)
  expect(meRes.ok()).toBe(true)
  const me = (await meRes.json()) as { user?: { id: number } }
  expect(typeof me.user?.id).toBe('number')
  return me.user!.id
}

async function createRepo(
  world: PlaywrightWorld,
  userId: number,
  overrides: Record<string, unknown>,
): Promise<{ id: number; updatedAt?: string; summary?: unknown }> {
  const suffix = Date.now()
  const res = await world.context.request.post(`${world.baseURL}/api/repositories`, {
    data: {
      githubUrl: `https://github.com/bdd-description-${suffix}/repo`,
      owner: `bdd-description-${suffix}`,
      name: 'repo',
      status: 'ready',
      progress: 100,
      users: [userId],
      createdBy: userId,
      ...overrides,
    },
  })

  expect(res.ok()).toBe(true)
  const body = (await res.json()) as {
    doc: { id: number; updatedAt?: string; summary?: unknown }
  }
  return body.doc
}

async function getRepository(
  world: PlaywrightWorld,
  repoId: number,
): Promise<{ updatedAt?: string; summary?: unknown }> {
  const res = await world.context.request.get(`${world.baseURL}/api/repositories/${repoId}`)
  expect(res.ok()).toBe(true)
  return (await res.json()) as { updatedAt?: string; summary?: unknown }
}

Given('che un repository è stato indicizzato con successo', async function (this: PlaywrightWorld) {
  const userId = await registerAndLogin(this)
  const repo = await createRepo(this, userId, { summary: TEST_SUMMARY })
  ;(this as DescriptionWorld).descriptionRepoId = repo.id
})

Given('il suo stato è "Pronto per le domande"', async function (this: PlaywrightWorld) {
  const repoId = (this as DescriptionWorld).descriptionRepoId
  expect(typeof repoId).toBe('number')
})

Given('una descrizione è già stata generata', async function (this: PlaywrightWorld) {
  const repoId = (this as DescriptionWorld).descriptionRepoId
  expect(typeof repoId).toBe('number')

  const repo = await getRepository(this, repoId as number)
  const w = this as DescriptionWorld
  w.initialUpdatedAt = repo.updatedAt
  w.initialSummary = repo.summary
})

Given(
  'che un repository è in errore durante la generazione della descrizione',
  async function (this: PlaywrightWorld) {
    const userId = await registerAndLogin(this)
    const repo = await createRepo(this, userId, {
      status: 'error',
      progress: 0,
      summary: null,
      errorMessage: 'Summary generation failed: servizio LLM non disponibile',
    })
    ;(this as DescriptionWorld).descriptionRepoId = repo.id
  },
)

When('accedo alla vista del repository', async function (this: PlaywrightWorld) {
  const repoId = (this as DescriptionWorld).descriptionRepoId
  expect(typeof repoId).toBe('number')
  await this.page.goto(`${this.baseURL}/repos/${repoId}`)
})

Then('il sistema mostra la descrizione generata automaticamente', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Resoconto')).toBeVisible()
  await expect(this.page.getByText(TEST_SUMMARY.description)).toBeVisible()
})

Then('la descrizione include lo scopo generale della repository', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText(TEST_SUMMARY.description)).toBeVisible()
})

Then('la descrizione include i principali componenti o moduli', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Componenti principali', { exact: false })).toBeVisible()
})

Then("la descrizione include una panoramica dell'architettura", async function (this: PlaywrightWorld) {
  await expect(this.page.getByText(TEST_SUMMARY.architecture)).toBeVisible()
})

Then('il sistema mostra la descrizione esistente senza rigenerarla', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText(TEST_SUMMARY.description)).toBeVisible()

  const w = this as DescriptionWorld
  expect(typeof w.descriptionRepoId).toBe('number')

  const repo = await getRepository(this, w.descriptionRepoId as number)
  expect(repo.updatedAt).toBe(w.initialUpdatedAt)
  expect(repo.summary).toEqual(w.initialSummary)
})

Then('il sistema mostra un messaggio di errore sulla descrizione', async function (this: PlaywrightWorld) {
  const alert = this.page.getByRole('alert').filter({ hasText: 'Summary generation failed' }).first()
  await expect(alert).toBeVisible()
})

Then("posso ritentare la generazione rilanciando l'analisi", async function (this: PlaywrightWorld) {
  await this.page.goto(this.baseURL)
  await expect(this.page.getByRole('button', { name: 'Analizza' })).toBeVisible()
})
