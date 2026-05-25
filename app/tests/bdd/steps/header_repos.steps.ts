import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

function buildUniqueEmail(): string {
  return `header-repos-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function registerAndLogin(world: PlaywrightWorld): Promise<void> {
  const email = buildUniqueEmail()
  const password = 'Password1'

  const createRes = await world.context.request.post(`${world.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createRes.ok()).toBe(true)

  await world.context.request.post(`${world.baseURL}/api/users/login`, {
    data: { email, password },
  })
}

Given("che sono un utente autenticato nell'applicazione", async function (this: PlaywrightWorld) {
  await registerAndLogin(this)
})

When("viene renderizzata l'interfaccia con l'header", async function (this: PlaywrightWorld) {
  await this.page.goto(this.baseURL)
})

Then('è visibile un link {string} nell\'header', async function (this: PlaywrightWorld, linkName: string) {
  const link = this.page
    .getByRole('navigation', { name: 'Navigazione principale' })
    .getByRole('link', { name: linkName })
  await expect(link).toBeVisible()
})

Given('il link {string} è visibile nell\'header', async function (this: PlaywrightWorld, linkName: string) {
  await this.page.goto(this.baseURL)
  await expect(
    this.page
      .getByRole('navigation', { name: 'Navigazione principale' })
      .getByRole('link', { name: linkName }),
  ).toBeVisible()
})

When('l\'utente clicca sul link {string}', async function (this: PlaywrightWorld, linkName: string) {
  await this.page
    .getByRole('navigation', { name: 'Navigazione principale' })
    .getByRole('link', { name: linkName })
    .click()
})

Then("l'utente viene reindirizzato alla pagina dei repository", async function (this: PlaywrightWorld) {
  await expect(this.page).toHaveURL(/\/repos\/?$/)
  await expect(this.page.getByRole('heading', { level: 1, name: 'Le tue repository' })).toBeVisible()
})

Given('che mi trovo nella pagina dei repository', async function (this: PlaywrightWorld) {
  await this.page.goto(`${this.baseURL}/repos`)
  await expect(this.page.getByRole('heading', { level: 1, name: 'Le tue repository' })).toBeVisible()
})

When("l'header viene mostrato", async function (this: PlaywrightWorld) {
  await expect(this.page.getByRole('banner')).toBeVisible()
})

Then('il link {string} risulta nello stato attivo', async function (this: PlaywrightWorld, linkName: string) {
  const link = this.page
    .getByRole('navigation', { name: 'Navigazione principale' })
    .getByRole('link', { name: linkName })
  await expect(link).toHaveAttribute('aria-current', 'page')
})
