import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

Given('I am an authenticated user', async function (this: PlaywrightWorld) {
  const email = buildUniqueEmail('homepage-auth')
  const password = 'Password1'

  const createResponse = await this.context.request.post(`${this.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createResponse.ok()).toBe(true)

  const loginResponse = await this.context.request.post(`${this.baseURL}/api/users/login`, {
    data: { email, password },
  })
  expect(loginResponse.ok()).toBe(true)
})

Given('I navigate to the homepage', async function (this: PlaywrightWorld) {
  await this.page.goto(this.baseURL)
})

Then('the page title should contain {string}', async function (this: PlaywrightWorld, title: string) {
  await expect(this.page).toHaveTitle(new RegExp(title))
})

Then('the main heading should be {string}', async function (this: PlaywrightWorld, text: string) {
  const heading = this.page.locator('h1').first()
  await expect(heading).toHaveText(text)
})

Then('I should see the authenticated homepage message', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText("You're already logged in.")).toBeVisible()
})

Then('I should see the logout button in the header', async function (this: PlaywrightWorld) {
  await expect(this.page.getByRole('button', { name: 'Logout' })).toBeVisible()
})

Then('I should see the authenticate button in the header', async function (this: PlaywrightWorld) {
  await expect(this.page.getByRole('link', { name: 'Authenticate' })).toBeVisible()
})

Then('I should be unauthenticated', async function (this: PlaywrightWorld) {
  const meResponse = await this.context.request.get(`${this.baseURL}/api/users/me`)
  const mePayload = (await meResponse.json()) as { user?: unknown }

  expect(meResponse.ok()).toBe(true)
  expect(mePayload.user ?? null).toBeNull()
})

When('I click the {string} button in the header', async function (this: PlaywrightWorld, buttonText: string) {
  await this.page.getByRole('button', { name: buttonText }).click()
})
