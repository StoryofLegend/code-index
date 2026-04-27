/**
 * Payload inviato dal RAG service al webhook /api/internal/webhook.
 * Rif: docs/api-contracts.md — "POST /api/internal/webhook"
 */
export type WebhookBody = {
  repo_id: string | number
  status: 'cloning' | 'summarizing' | 'embedding' | 'ready' | 'error'
  progress?: number
  commit_id?: string
  summary?: Record<string, unknown>
  error_message?: string
  index_run_id?: string
}

export function parseWebhookBody(body: unknown): WebhookBody | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Partial<WebhookBody>
  if (b.repo_id == null || typeof b.status !== 'string') return null

  const validStatuses = ['cloning', 'summarizing', 'embedding', 'ready', 'error']
  if (!validStatuses.includes(b.status)) return null

  return {
    repo_id: b.repo_id,
    status: b.status as WebhookBody['status'],
    progress: typeof b.progress === 'number' ? b.progress : 0,
    commit_id: typeof b.commit_id === 'string' ? b.commit_id : undefined,
    summary:
      b.summary != null && typeof b.summary === 'object'
        ? (b.summary as Record<string, unknown>)
        : undefined,
    error_message: typeof b.error_message === 'string' ? b.error_message : undefined,
    index_run_id: typeof b.index_run_id === 'string' && b.index_run_id.length > 0 ? b.index_run_id : undefined,
  }
}

/**
 * Payload per avviare l'indicizzazione sul RAG service.
 * Rif: docs/api-contracts.md — "POST /index"
 */
export type IndexJobPayload = {
  repo_id: number
  git_url: string
  webhook_url: string
  webhook_secret: string
  index_run_id: string
}
