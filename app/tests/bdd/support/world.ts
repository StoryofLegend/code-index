import { World, IWorldOptions, setWorldConstructor } from '@cucumber/cucumber'
import type { Browser, BrowserContext, Page } from '@playwright/test'

export class PlaywrightWorld extends World {
  browser!: Browser
  context!: BrowserContext
  page!: Page
  baseURL: string = process.env.BASE_URL ?? 'http://localhost:3000'

  constructor(options: IWorldOptions) {
    super(options)
  }
}

setWorldConstructor(PlaywrightWorld)
