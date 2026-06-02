import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function registerAndLogin(world: PlaywrightWorld): Promise<{ userId: number; email: string }> {
  const email = buildUniqueEmail('interrogazione-bdd')
  const password = 'Password1'

  const createRes = await world.context.request.post(`${world.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createRes.ok()).toBe(true)

  await world.context.request.post(`${world.baseURL}/api/users/login`, {
    data: { email, password },
  })

  const meRes = await world.context.request.get(`${world.baseURL}/api/users/me`)
  expect(meRes.ok()).toBe(true)
  const me = (await meRes.json()) as { user?: { id: number } }
  const userId = me.user?.id
  expect(typeof userId).toBe('number')

  return { userId: userId as number, email }
}

async function createRepoForUser(
  world: PlaywrightWorld,
  userId: number,
  status: 'ready' | 'pending' | 'error',
): Promise<number> {
  const suffix = Date.now()
  const res = await world.context.request.post(`${world.baseURL}/api/repositories`, {
    data: {
      githubUrl: `https://github.com/bdd-interrogazione-${suffix}/repo`,
      owner: `bdd-interrogazione-${suffix}`,
      name: 'repo',
      status,
      progress: status === 'ready' ? 100 : 0,
      errorMessage: status === 'error' ? 'Indicizzazione fallita durante il test BDD' : undefined,
      users: [userId],
      createdBy: userId,
    },
  })
  expect(res.ok()).toBe(true)
  const body = (await res.json()) as { doc: { id: number } }
  return body.doc.id
}

async function mockChatResponse(world: PlaywrightWorld): Promise<void> {
  await world.page.route('**/api/repos/*/chat', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }

    const answer = 'Risposta simulata dal server per il test BDD.'

    await route.fulfill({
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'x-vercel-ai-data-stream': 'v1',
        'x-chat-session-id': 'bdd-chat-session',
      },
      body: [
        `0:${JSON.stringify(answer)}`,
        `d:${JSON.stringify({
          finishReason: 'stop',
          usage: {
            promptTokens: 0,
            completionTokens: Math.max(1, Math.ceil(answer.length / 4)),
          },
        })}`,
        '',
      ].join('\n'),
    })
  })
}

Given('che sono autenticato', async function (this: PlaywrightWorld) {
  const { userId, email } = await registerAndLogin(this)
  const w = this as PlaywrightWorld & { bddUserId?: number; bddEmail?: string }
  w.bddUserId = userId
  w.bddEmail = email
})

Given(
  'che esiste una repository in stato {string} a cui ho accesso',
  async function (this: PlaywrightWorld, status: string) {
    const w = this as PlaywrightWorld & { bddUserId?: number; bddRepoId?: number }
    const userId = w.bddUserId
    expect(typeof userId).toBe('number')

    const repoStatus = status === 'ready' || status === 'error' ? status : 'pending'
    const repoId = await createRepoForUser(this, userId as number, repoStatus)
    w.bddRepoId = repoId
  },
)

Given('che sono sulla pagina della repository', async function (this: PlaywrightWorld) {
  const w = this as PlaywrightWorld & { bddRepoId?: number }
  const repoId = w.bddRepoId
  expect(typeof repoId).toBe('number')
  await this.page.goto(`${this.baseURL}/repos/${repoId}`)
})

When(
  'invio nella chat la domanda {string}',
  async function (this: PlaywrightWorld, domanda: string) {
    await mockChatResponse(this)

    const ta = this.page.getByPlaceholder('Scrivi una domanda sul codice…')
    await expect(ta).toBeVisible({ timeout: 15_000 })
    await ta.fill(domanda)
    await this.page.getByRole('button', { name: 'Invia' }).click()
  },
)

Then('vedo il mio messaggio nella chat', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Dove viene utilizzata la funzione X?', { exact: true })).toBeVisible({
    timeout: 15_000,
  })
})

Then('vedo il messaggio {string} nella chat', async function (this: PlaywrightWorld, messaggio: string) {
  await expect(this.page.getByText(messaggio, { exact: true })).toBeVisible({
    timeout: 15_000,
  })
})

Then("compare una risposta dell'assistente che contiene testo simulato dal server", async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('simulata', { exact: false })).toBeVisible({ timeout: 20_000 })
})

Then('il campo chat resta disponibile', async function (this: PlaywrightWorld) {
  await expect(this.page.getByPlaceholder('Scrivi una domanda sul codice…')).toBeVisible({ timeout: 15_000 })
})

When('la barra di testo della chat è vuota', async function (this: PlaywrightWorld) {
  const ta = this.page.getByPlaceholder('Scrivi una domanda sul codice…')
  await expect(ta).toBeVisible({ timeout: 15_000 })
  await ta.fill('')
})

Then('il pulsante di invio della chat risulta disabilitato', async function (this: PlaywrightWorld) {
  await expect(this.page.getByRole('button', { name: 'Invia' })).toBeDisabled()
})

Then("non è visibile il campo di input della chat pronto all'uso", async function (this: PlaywrightWorld) {
  await expect(this.page.getByPlaceholder('Scrivi una domanda sul codice…')).toHaveCount(0)
})

Then('il campo di input della chat è disabilitato', async function (this: PlaywrightWorld) {
  await expect(this.page.getByPlaceholder('Scrivi una domanda sul codice…')).toBeDisabled({
    timeout: 15_000,
  })
})

Then('è visibile il testo {string}', async function (this: PlaywrightWorld, testo: string) {
  await expect(this.page.getByText(testo)).toBeVisible({ timeout: 15_000 })
})
