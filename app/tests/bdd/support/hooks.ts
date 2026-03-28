import { BeforeAll, AfterAll, Before, After } from '@cucumber/cucumber'
import { chromium, Browser } from '@playwright/test'
import type { PlaywrightWorld } from './world.js'

let browser: Browser

BeforeAll(async function () {
  browser = await chromium.launch()
})

AfterAll(async function () {
  await browser?.close()
})

Before(async function (this: PlaywrightWorld) {
  this.browser = browser
  this.context = await browser.newContext({ baseURL: this.baseURL })
  this.page = await this.context.newPage()
})

After(async function (this: PlaywrightWorld) {
  await this.page?.close()
  await this.context?.close()
})
