import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

type RepositoryListWorld = PlaywrightWorld & {
  repositoryListUserId?: number
  selectedRepositoryName?: string
}

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function registerAndLogin(world: PlaywrightWorld): Promise<number> {
  const email = buildUniqueEmail('repository-list-bdd')
  const password = 'Password1'

  const createResponse = await world.context.request.post(`${world.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createResponse.ok()).toBe(true)

  const loginResponse = await world.context.request.post(`${world.baseURL}/api/users/login`, {
    data: { email, password },
  })
  expect(loginResponse.ok()).toBe(true)

  const meResponse = await world.context.request.get(`${world.baseURL}/api/users/me`)
  expect(meResponse.ok()).toBe(true)
  const me = (await meResponse.json()) as { user?: { id: number } }
  expect(typeof me.user?.id).toBe('number')

  return me.user!.id
}

async function createReadyRepository(
  world: PlaywrightWorld,
  params: { userId: number; name: string },
): Promise<number> {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const response = await world.context.request.post(`${world.baseURL}/api/repositories`, {
    data: {
      githubUrl: `https://github.com/bdd-repository-list-${suffix}/${params.name}`,
      owner: `bdd-repository-list-${suffix}`,
      name: params.name,
      status: 'ready',
      progress: 100,
      users: [params.userId],
      createdBy: params.userId,
    },
  })

  expect(response.ok()).toBe(true)
  const body = (await response.json()) as { doc: { id: number } }
  return body.doc.id
}

async function ensureRepositoryListUser(world: PlaywrightWorld): Promise<number> {
  const w = world as RepositoryListWorld
  if (typeof w.repositoryListUserId === 'number') {
    return w.repositoryListUserId
  }

  const userId = await registerAndLogin(world)
  w.repositoryListUserId = userId
  return userId
}

Given(
  'che ho gia indicizzato con successo i repository {string} e {string}',
  async function (this: PlaywrightWorld, firstRepository: string, secondRepository: string) {
    const userId = await ensureRepositoryListUser(this)

    await createReadyRepository(this, { userId, name: firstRepository })
    await createReadyRepository(this, { userId, name: secondRepository })
  },
)

Given('che visualizzo la lista dei repository indicizzati', async function (this: PlaywrightWorld) {
  const userId = await ensureRepositoryListUser(this)
  const repositoryName = 'Progetto-Alpha'

  await createReadyRepository(this, { userId, name: repositoryName })
  ;(this as RepositoryListWorld).selectedRepositoryName = repositoryName

  await this.page.goto(`${this.baseURL}/repos`)
  await expect(
    this.page.getByRole('heading', { level: 1, name: 'Le tue repository' }),
  ).toBeVisible()
  await expect(this.page.getByRole('link', { name: new RegExp(repositoryName) })).toBeVisible()
})

Given('che non ho repository indicizzati', async function (this: PlaywrightWorld) {
  await ensureRepositoryListUser(this)
})

When("accedo alla dashboard dell'applicazione", async function (this: PlaywrightWorld) {
  await this.page.goto(`${this.baseURL}/repos`)
})

When('seleziono un repository dalla dashboard', async function (this: PlaywrightWorld) {
  const repositoryName = (this as RepositoryListWorld).selectedRepositoryName ?? 'Progetto-Alpha'
  await this.page.getByRole('link', { name: new RegExp(repositoryName) }).click()
})

Then(
  'visualizzo una lista contenente {string} e {string} con il loro stato attuale',
  async function (this: PlaywrightWorld, firstRepository: string, secondRepository: string) {
    await expect(this.page.getByRole('link', { name: new RegExp(firstRepository) })).toBeVisible()
    await expect(this.page.getByRole('link', { name: new RegExp(secondRepository) })).toBeVisible()
  },
)

Then(
  'per ogni repository viene mostrato il relativo stato attuale',
  async function (this: PlaywrightWorld) {
    await expect(this.page.getByText('Pronto', { exact: true })).toHaveCount(2)
  },
)

Then(
  "i repository pronti all'uso mostrano lo stato {string}",
  async function (this: PlaywrightWorld, statusLabel: string) {
    await expect(this.page.getByText(statusLabel, { exact: true })).toHaveCount(2)
  },
)

Then(
  'vengo reindirizzato alla pagina dedicata al repository selezionato',
  async function (this: PlaywrightWorld) {
    const repositoryName = (this as RepositoryListWorld).selectedRepositoryName ?? 'Progetto-Alpha'

    await expect(this.page).toHaveURL(/\/repos\/\d+$/)
    await expect(this.page.getByRole('heading', { level: 1, name: repositoryName })).toBeVisible()
  },
)

Then(
  "visualizzo un messaggio informativo che indica l'assenza di repository disponibili",
  async function (this: PlaywrightWorld) {
    await expect(this.page.getByText('Nessuna repository indicizzata.')).toBeVisible()
  },
)
