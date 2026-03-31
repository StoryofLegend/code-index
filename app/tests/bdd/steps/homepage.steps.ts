import { Given, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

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
