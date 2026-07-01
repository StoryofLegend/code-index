import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

const REPO_GITHUB_URL = 'https://github.com/bdd-url-display/microsoft/TypeScript'

function buildUniqueEmail(): string {
  return `bdd-url-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function registerAndLogin(world: PlaywrightWorld): Promise<number> {
  const email = buildUniqueEmail()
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
  expect(typeof me.user?.id).toBe('number')
  return me.user!.id
}

type UrlWorld = PlaywrightWorld & {
  bddUserId?: number
  bddRepoId?: number
  bddGithubUrl?: string
}

Given('che esiste una repository indicizzata a cui ho accesso', async function (this: UrlWorld) {
  const userId = await registerAndLogin(this)
  const suffix = Date.now()

  const res = await this.context.request.post(`${this.baseURL}/api/repositories`, {
    data: {
      githubUrl: REPO_GITHUB_URL,
      owner: `bdd-url-${suffix}`,
      name: 'TypeScript',
      status: 'ready',
      progress: 100,
      users: [userId],
      createdBy: userId,
    },
  })
  expect(res.ok()).toBe(true)
  const body = (await res.json()) as { doc: { id: number } }

  this.bddUserId = userId
  this.bddRepoId = body.doc.id
  this.bddGithubUrl = REPO_GITHUB_URL
})

When('mi trovo sulla pagina di dettaglio della repository', async function (this: UrlWorld) {
  const repoId = this.bddRepoId
  expect(typeof repoId).toBe('number')
  await this.page.goto(`${this.baseURL}/repos/${repoId}`)
})

Then('visualizzo l\'url cliccabile del repository originale', async function (this: UrlWorld) {
  const githubUrl = this.bddGithubUrl
  expect(githubUrl).toBeTruthy()

  const link = this.page.getByRole('link', { name: githubUrl })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', githubUrl!)
  await expect(link).toHaveAttribute('target', '_blank')
})
