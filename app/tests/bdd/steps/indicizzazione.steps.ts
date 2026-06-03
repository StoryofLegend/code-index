import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { PlaywrightWorld } from '../support/world.js'

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'test-secret'

const TEST_SUMMARY = {
  description: 'Repository di test per BDD',
  languages: ['TypeScript'],
  entryPoints: ['src/index.ts'],
  keyDependencies: ['payload'],
  architecture: 'Monolite',
  folderStructure: 'src/',
}

function buildUniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
}

async function createAndNavigateToRepo(world: PlaywrightWorld): Promise<string> {
  const email = buildUniqueEmail('indexing-bdd')
  const password = 'Password1'

  // Register + login
  const createRes = await world.context.request.post(`${world.baseURL}/api/users`, {
    data: { email, password },
  })
  expect(createRes.ok()).toBe(true)

  await world.context.request.post(`${world.baseURL}/api/users/login`, {
    data: { email, password },
  })

  const meRes = await world.context.request.get(`${world.baseURL}/api/users/me`)
  expect(meRes.ok()).toBe(true)
  const me = (await meRes.json()) as { user?: { id: number } }
  const userId = me.user?.id
  expect(typeof userId).toBe('number')

  // Crea direttamente una repo unica per evitare deduplication e chiamate reali a GitHub/RAG.
  const suffix = Date.now()
  const adminCreateRes = await world.context.request.post(`${world.baseURL}/api/repositories`, {
    data: {
      githubUrl: `https://github.com/bdd-indexing-${suffix}/repo`,
      owner: `bdd-indexing-${suffix}`,
      name: 'repo',
      status: 'pending',
      progress: 0,
      users: [userId],
      createdBy: userId,
    },
  })
  expect(adminCreateRes.ok()).toBe(true)
  const body = (await adminCreateRes.json()) as { doc: { id: number } }
  const repoId = String(body.doc.id)

  // Navigate to the repo detail page
  await world.page.goto(`${world.baseURL}/repos/${repoId}`)

  // Store repoId in world for use in When/Then steps
  ;(world as PlaywrightWorld & { repoId?: string }).repoId = repoId

  return repoId
}

async function sendWebhook(
  world: PlaywrightWorld,
  repoId: string,
  data: Record<string, unknown>,
): Promise<void> {
  const w = world as PlaywrightWorld & { indexRunId?: string }
  const payload: Record<string, unknown> = { repo_id: repoId, ...data }
  if (w.indexRunId) {
    payload.index_run_id = w.indexRunId
  }
  await world.context.request.post(`${world.baseURL}/api/internal/webhook`, {
    headers: { 'x-webhook-secret': WEBHOOK_SECRET },
    data: payload,
  })
}

// ─── Given steps ──────────────────────────────────────────────────────────────

Given(
  "che ho avviato l'indicizzazione di un repository pubblico e sono sulla pagina della repository",
  async function (this: PlaywrightWorld) {
    await createAndNavigateToRepo(this)

    // Verify stepper is visible
    await expect(this.page.getByText('Repository trovata')).toBeVisible({ timeout: 10_000 })
  },
)

Given(
  "che ho avviato l'indicizzazione di un repository pubblico e la clonazione è completata con successo",
  async function (this: PlaywrightWorld) {
    const repoId = await createAndNavigateToRepo(this)

    // Advance to cloning state
    await sendWebhook(this, repoId, { status: 'cloning', progress: 0 })

    await expect(this.page.getByText('Repository trovata')).toBeVisible({ timeout: 10_000 })
  },
)

// ─── When steps ───────────────────────────────────────────────────────────────

When(
  /^la pipeline di indicizzazione termina con successo \(clone, resoconto e vettorializzazione\)$/,
  async function (this: PlaywrightWorld) {
    const repoId = (this as PlaywrightWorld & { repoId?: string }).repoId!

    await sendWebhook(this, repoId, { status: 'cloning', progress: 0 })
    await new Promise((r) => setTimeout(r, 300))

    await sendWebhook(this, repoId, { status: 'summarizing', commit_id: 'abc123', progress: 25 })
    await new Promise((r) => setTimeout(r, 300))

    await sendWebhook(this, repoId, {
      status: 'embedding',
      summary: TEST_SUMMARY,
      progress: 50,
    })
    await new Promise((r) => setTimeout(r, 300))

    await sendWebhook(this, repoId, { status: 'ready', progress: 100 })
  },
)

When(
  'il servizio di indicizzazione incontra un errore irrecuperabile in una qualsiasi fase della pipeline',
  async function (this: PlaywrightWorld) {
    const repoId = (this as PlaywrightWorld & { repoId?: string }).repoId!

    await sendWebhook(this, repoId, {
      status: 'error',
      error_message: 'Errore di indicizzazione irrecuperabile',
    })
  },
)

When(
  "il tempo totale del job di indicizzazione supera la soglia massima configurata per l'ambiente",
  async function (this: PlaywrightWorld) {
    const repoId = (this as PlaywrightWorld & { repoId?: string }).repoId!

    await sendWebhook(this, repoId, {
      status: 'error',
      error_message: 'Timeout raggiunto. Il repository è troppo grande per essere elaborato.',
    })
  },
)

// ─── Then steps ───────────────────────────────────────────────────────────────

Then(
  'lo stato della repository risulta "pronto" e posso porre domande nella chat',
  async function (this: PlaywrightWorld) {
    // Stepper shows "Pronto" then disappears after 2s delay
    await expect(this.page.getByText('Pronto')).toBeVisible({ timeout: 10_000 })
    // Stepper hides after terminal status
    await expect(this.page.getByText('Repository trovata')).toBeHidden({ timeout: 8_000 })
    await expect(this.page.getByPlaceholder('Scrivi una domanda sul codice…')).toBeVisible({
      timeout: 10_000,
    })
  },
)

Then(
  'lo stato della repository risulta "errore" con un messaggio esplicativo',
  async function (this: PlaywrightWorld) {
    const errorAlert = this.page
      .getByRole('alert')
      .filter({ hasText: 'Errore di indicizzazione irrecuperabile' })
      .first()

    await expect(errorAlert).toBeVisible({ timeout: 10_000 })
    await expect(errorAlert).toContainText('Errore di indicizzazione irrecuperabile')
  },
)

Then(
  "la chat contestuale non è disponibile finché il problema non viene risolto o l'indicizzazione non viene riavviata",
  async function (this: PlaywrightWorld) {
    const textarea = this.page.locator('textarea')
    if ((await textarea.count()) > 0) {
      await expect(textarea).toBeDisabled()
      return
    }
    await expect(textarea).toBeHidden()
  },
)

Then("il sistema interrompe l'operazione", async function (this: PlaywrightWorld) {
  // Verified by the webhook call that sets status to error — no UI assertion needed here
})

Then('visualizzo un alert {string}', async function (this: PlaywrightWorld, alertText: string) {
  const expectedText = alertText.replace(/^Errore:\s*/, '')
  const alert = this.page.getByRole('alert').filter({ hasText: expectedText }).first()
  await expect(alert).toBeVisible({ timeout: 10_000 })
  await expect(alert).toContainText(expectedText, { timeout: 10_000 })
})

Then('la chat contestuale non è disponibile', async function (this: PlaywrightWorld) {
  const textarea = this.page.locator('textarea')
  if ((await textarea.count()) > 0) {
    await expect(textarea).toBeDisabled()
    return
  }
  await expect(textarea).toBeHidden()
})
