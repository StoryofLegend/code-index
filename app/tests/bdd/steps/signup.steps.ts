import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

function buildUniqueEmail(): string {
  return `signup-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

Given('I navigate to the registration page', async function (this: PlaywrightWorld) {
  await this.page.goto(`${this.baseURL}/register`)
})

When('I enter a valid email and a compliant password', async function (this: PlaywrightWorld) {
  const email = buildUniqueEmail()
  const password = 'Password1'

  await this.page.fill('input[name="email"]', email)
  await this.page.fill('input[name="password"]', password)
})

Given('an account already exists with a given email', async function (this: PlaywrightWorld) {
  const email = buildUniqueEmail()
  const password = 'Password1'

  const createResponse = await this.context.request.post(`${this.baseURL}/api/users`, {
    data: { email, password },
  })

  expect(createResponse.ok()).toBe(true)
  this.parameters.signupDuplicateEmail = email
})

When('I enter an already used email and a compliant password', async function (this: PlaywrightWorld) {
  const email = String(this.parameters.signupDuplicateEmail ?? '')
  const password = 'Password1'

  await this.page.fill('input[name="email"]', email)
  await this.page.fill('input[name="password"]', password)
})

When('I click the {string} button', { timeout: 15000 }, async function (this: PlaywrightWorld, buttonText: string) {
  const registerResponse = this.page.waitForResponse(
    (response) => response.url().includes('/api/auth/register') && response.request().method() === 'POST',
  )

  await this.page.getByRole('button', { name: buttonText }).click()
  await expect(await registerResponse).toBeTruthy()
})

Then('I should be authenticated', async function (this: PlaywrightWorld) {
  const meResponse = await this.context.request.get(`${this.baseURL}/api/users/me`)
  const mePayload = (await meResponse.json()) as { user?: unknown }

  expect(meResponse.ok()).toBe(true)
  expect(Boolean(mePayload.user)).toBe(true)
})

Then('I should be redirected to the homepage', async function (this: PlaywrightWorld) {
  await expect(this.page).toHaveURL(this.baseURL + '/')
})

Then('I should see an email already used error message', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('This email has already been used.')).toBeVisible()
})
