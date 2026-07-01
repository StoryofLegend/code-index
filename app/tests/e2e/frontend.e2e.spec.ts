import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const baseURL = 'http://localhost:3000'

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function authenticateFrontendUser(page: Page): Promise<number> {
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

  const meResponse = await page.context().request.get(`${baseURL}/api/users/me`)
  expect(meResponse.ok()).toBe(true)
  const me = (await meResponse.json()) as { user?: { id?: number } }
  const userId = me.user?.id
  expect(typeof userId).toBe('number')

  return userId as number
}

async function createRepositoryForUser(
  page: Page,
  userId: number,
): Promise<{ id: number; githubUrl: string }> {
  const suffix = Date.now()
  const githubUrl = `https://github.com/microsoft/TypeScript-${suffix}`
  const createResponse = await page.context().request.post(`${baseURL}/api/repositories`, {
    data: {
      githubUrl,
      owner: 'microsoft',
      name: 'TypeScript',
      status: 'pending',
      progress: 0,
      users: [userId],
      createdBy: userId,
    },
  })
  expect(createResponse.ok()).toBe(true)
  const body = (await createResponse.json()) as { doc: { id: number } }

  return { id: body.doc.id, githubUrl }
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

  test('shows Repos link in header for authenticated users', async ({ page }) => {
    await authenticateFrontendUser(page)
    await page.goto(baseURL)

    const reposLink = page
      .getByRole('navigation', { name: 'Navigazione principale' })
      .getByRole('link', { name: 'Repos' })
    await expect(reposLink).toBeVisible()
  })

  test('navigates to /repos when clicking Repos in header', async ({ page }) => {
    await authenticateFrontendUser(page)
    await page.goto(baseURL)

    await page
      .getByRole('navigation', { name: 'Navigazione principale' })
      .getByRole('link', { name: 'Repos' })
      .click()

    await expect(page).toHaveURL(/\/repos\/?$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Le tue repository' })).toBeVisible()
  })

  test('marks Repos link as active on /repos page', async ({ page }) => {
    await authenticateFrontendUser(page)
    await page.goto(`${baseURL}/repos`)

    const reposLink = page
      .getByRole('navigation', { name: 'Navigazione principale' })
      .getByRole('link', { name: 'Repos' })
    await expect(reposLink).toHaveAttribute('aria-current', 'page')
  })

  test('lets an authenticated user submit a public Git repository URL', async ({ page }) => {
    const userId = await authenticateFrontendUser(page)
    const { id: repoId, githubUrl } = await createRepositoryForUser(page, userId)

    await page.route('**/api/repos', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: repoId,
          owner: 'microsoft',
          name: 'TypeScript',
          status: 'pending',
        }),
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

    const repoLink = page.getByRole('link', { name: githubUrl })
    await expect(repoLink).toBeVisible()
    await expect(repoLink).toHaveAttribute('href', githubUrl)
  })

  test('shows clickable repository URL on repo detail page', async ({ page }) => {
    const userId = await authenticateFrontendUser(page)
    const { id: repoId, githubUrl } = await createRepositoryForUser(page, userId)

    await page.goto(`${baseURL}/repos/${repoId}`)

    await expect(page.getByRole('heading', { level: 1, name: 'TypeScript' })).toBeVisible()
    const repoLink = page.getByRole('link', { name: githubUrl })
    await expect(repoLink).toBeVisible()
    await expect(repoLink).toHaveAttribute('href', githubUrl)
    await expect(repoLink).toHaveAttribute('target', '_blank')
  })
})
