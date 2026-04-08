import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

const publicGitHubRepositories = new Set(['microsoft/TypeScript'])

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function authenticateUser(this: PlaywrightWorld) {
  const email = buildUniqueEmail('git-url')
  const password = 'Password1'

  const createResponse = await this.context.request.post(`${this.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createResponse.ok()).toBe(true)

  const loginResponse = await this.context.request.post(`${this.baseURL}/api/users/login`, {
    data: { email, password },
  })
  expect(loginResponse.ok()).toBe(true)
}

async function mockRepositoryAvailability(this: PlaywrightWorld) {
  await this.page.route('https://api.github.com/repos/**', async (route) => {
    const requestUrl = new URL(route.request().url())
    const repositoryPath = requestUrl.pathname.replace(/^\/repos\//, '')
    const isPublicRepository = publicGitHubRepositories.has(repositoryPath)

    await route.fulfill({
      status: isPublicRepository ? 200 : 404,
      contentType: 'application/json',
      body: isPublicRepository ? '{"private":false}' : '{"message":"Not Found"}',
    })
  })
}

Given("che mi trovo sulla homepage dell'applicazione", async function (this: PlaywrightWorld) {
  await authenticateUser.call(this)
  await mockRepositoryAvailability.call(this)
  await this.page.goto(this.baseURL)
})

When(
  "inserisco l'URL di un repository Git valido {string}",
  async function (this: PlaywrightWorld, repositoryUrl: string) {
    await this.page.getByRole('textbox', { name: 'URL repository Git' }).fill(repositoryUrl)
  },
)

When(
  "inserisco l'URL di un repository Git non valido {string}",
  async function (this: PlaywrightWorld, repositoryUrl: string) {
    await this.page.getByRole('textbox', { name: 'URL repository Git' }).fill(repositoryUrl)
  },
)

When('clicco su {string}', async function (this: PlaywrightWorld, buttonText: string) {
  await this.page.getByRole('button', { name: buttonText }).click()
})

Then('visualizzo prima un messaggio di loading', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Loading...')).toBeVisible()
})

Then(
  'poi visualizzo messaggio di conferma di {string}',
  async function (this: PlaywrightWorld, message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
  },
)

Then(
  'visualizzo messaggio di errore {string}',
  async function (this: PlaywrightWorld, message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
  },
)
