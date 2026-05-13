import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const baseURL = 'http://localhost:3000'

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function authenticateFrontendUser(page: Page) {
  const email = buildUniqueEmail('frontend-git-url')
  const password = 'Password1'

  const createResponse = await page.context().request.post(`${baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createResponse.ok()).toBe(true)

  const loginResponse = await page.context().request.post(`${baseURL}/api/users/login`, {
    data: { email, password },
  })
  expect(loginResponse.ok()).toBe(true)
}

test.describe('Frontend', () => {
  test('can go on homepage', async ({ page }) => {
    await page.goto(baseURL)

    await expect(page).toHaveTitle(/code-index/)

    const heading = page.locator('h1').first()
    await expect(heading).toHaveText('code-index')
  })

  test('does not show the Git URL form to unauthenticated visitors', async ({ page }) => {
    await page.goto(baseURL)

    await expect(page.getByRole('textbox', { name: 'URL repository Git' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Analizza' })).toBeHidden()
  })

  test('lets an authenticated user submit a public Git repository URL', async ({ page }) => {
    await authenticateFrontendUser(page)
    await page.route('https://api.github.com/repos/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"private":false}',
      })
    })

    await page.goto(baseURL)
    await page
      .getByRole('textbox', { name: 'URL repository Git' })
      .fill('https://github.com/microsoft/TypeScript')
    await page.getByRole('button', { name: 'Analizza' }).click()

    await expect(page.getByText('Loading...')).toBeVisible()
    await expect(page).toHaveURL(/\/repos\/\d+/)
    await expect(page.getByRole('heading', { level: 1, name: 'TypeScript' })).toBeVisible()
  })
})
