import { BeforeAll, AfterAll, Before, After, setDefaultTimeout } from '@cucumber/cucumber'
import 'dotenv/config'
import dotenv from 'dotenv'
import type { Browser } from '@playwright/test'
import type { PlaywrightWorld } from './world.js'

let browser: Browser

setDefaultTimeout(30_000)

dotenv.config({ path: '.env.local', override: false })

BeforeAll({ timeout: 30_000 }, async function () {
  const { chromium } = await import('@playwright/test')
  browser = await chromium.launch()
})

AfterAll({ timeout: 30_000 }, async function () {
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
