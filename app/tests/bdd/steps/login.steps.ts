import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

Given('I am a registered user', async function (this: PlaywrightWorld) {
  const email = buildUniqueEmail('login-valid')
  const password = 'Password1'

  const createResponse = await this.context.request.post(`${this.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createResponse.ok()).toBe(true)

  this.parameters.loginEmail = email
  this.parameters.loginPassword = password
})

Given('I navigate to the login page', async function (this: PlaywrightWorld) {
  await this.page.goto(`${this.baseURL}/login`)
})

When('I enter valid login credentials', async function (this: PlaywrightWorld) {
  const email = String(this.parameters.loginEmail ?? '')
  const password = String(this.parameters.loginPassword ?? '')

  await this.page.fill('input[name="email"]', email)
  await this.page.fill('input[name="password"]', password)
})

When('I enter invalid login credentials', async function (this: PlaywrightWorld) {
  await this.page.fill('input[name="email"]', buildUniqueEmail('login-invalid'))
  await this.page.fill('input[name="password"]', 'WrongPassword1')
})

When('I submit the login form', async function (this: PlaywrightWorld) {
  const loginResponse = this.page.waitForResponse(
    (response) => response.url().includes('/api/auth/login') && response.request().method() === 'POST',
  )

  await this.page.getByRole('button', { name: 'Login' }).click()
  await expect(await loginResponse).toBeTruthy()
})

Then('I should be authenticated after login', async function (this: PlaywrightWorld) {
  const meResponse = await this.context.request.get(`${this.baseURL}/api/users/me`)
  const mePayload = (await meResponse.json()) as { user?: unknown }

  expect(meResponse.ok()).toBe(true)
  expect(Boolean(mePayload.user)).toBe(true)
})

Then('I should be redirected to the homepage after login', async function (this: PlaywrightWorld) {
  await expect(this.page).toHaveURL(this.baseURL + '/')
})

Then('I should see a login error message', async function (this: PlaywrightWorld) {
  await expect(this.page.getByText('Invalid email or password.')).toBeVisible()
})

Then('I should remain on the login page', async function (this: PlaywrightWorld) {
  await expect(this.page).toHaveURL(this.baseURL + '/login')
})
