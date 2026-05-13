import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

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

async function mockReposEndpoint(this: PlaywrightWorld, succeed: boolean) {
  await this.page.route('**/api/repos', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }

    if (succeed) {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 9999,
          owner: 'microsoft',
          name: 'TypeScript',
          status: 'pending',
        }),
      })
    } else {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'repository_not_found' }),
      })
    }
  })
}

Given("che mi trovo sulla homepage dell'applicazione", async function (this: PlaywrightWorld) {
  await authenticateUser.call(this)
  await this.page.goto(this.baseURL)
})

When(
  "inserisco l'URL di un repository Git valido {string}",
  async function (this: PlaywrightWorld, repositoryUrl: string) {
    await mockReposEndpoint.call(this, true)
    await this.page.getByRole('textbox', { name: 'URL repository Git' }).fill(repositoryUrl)
  },
)

When(
  "inserisco l'URL di un repository Git non valido {string}",
  async function (this: PlaywrightWorld, repositoryUrl: string) {
    await mockReposEndpoint.call(this, false)
    await this.page.getByRole('textbox', { name: 'URL repository Git' }).fill(repositoryUrl)
  },
)

When('clicco su {string}', async function (this: PlaywrightWorld, buttonText: string) {
  await this.page.getByRole('button', { name: buttonText }).click()
})

Then('visualizzo prima un messaggio di loading', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Loading...')).toBeVisible()
})

Then('vengo reindirizzato alla pagina della repository', async function (this: PlaywrightWorld) {
  await expect(this.page).toHaveURL(/\/repos\/\d+/, { timeout: 10_000 })
})

Then(
  'visualizzo messaggio di errore {string}',
  async function (this: PlaywrightWorld, message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
  },
)
