import { randomUUID } from 'crypto'

export const IN_PROGRESS_STATUSES = [
  'pending',
  'cloning',
  'summarizing',
  'embedding',
] as const

export type InProgressStatus = (typeof IN_PROGRESS_STATUSES)[number]

export function getIndexMaxDurationMs(): number {
  const raw = process.env.INDEX_MAX_DURATION_MS
  if (raw != null && raw !== '' && !Number.isNaN(Number(raw))) {
    return Number(raw)
  }
  return 30 * 60 * 1000
}

export function getIndexLeaseMs(): number {
  const raw = process.env.INDEX_LEASE_MS
  if (raw != null && raw !== '' && !Number.isNaN(Number(raw))) {
    return Number(raw)
  }
  return 2 * 60 * 1000
}

export function isIndexingInProgress(status: string): boolean {
  return (IN_PROGRESS_STATUSES as readonly string[]).includes(status)
}

type RepoWithRun = {
  status: string
  indexRunId?: string | null
  indexStartedAt?: string | null
  indexLeaseUntil?: string | null
}

/**
 * Run considerata stale: metadata mancanti, lease scaduta, o superato il tempo massimo.
 */
export function isRunStale(repo: RepoWithRun, now: Date): boolean {
  if (!isIndexingInProgress(repo.status)) {
    return false
  }
  if (!repo.indexRunId || !repo.indexStartedAt) {
    return true
  }
  const started = new Date(repo.indexStartedAt).getTime()
  if (Number.isNaN(started)) {
    return true
  }
  if (now.getTime() - started > getIndexMaxDurationMs()) {
    return true
  }
  if (!repo.indexLeaseUntil) {
    return true
  }
  const leaseUntil = new Date(repo.indexLeaseUntil).getTime()
  if (Number.isNaN(leaseUntil)) {
    return true
  }
  return now.getTime() > leaseUntil
}

export function newRunState(attemptIndex: number): {
  indexRunId: string
  indexStartedAt: string
  indexLeaseUntil: string
  lastIndexHeartbeatAt: string
  indexAttempts: number
} {
  const now = new Date()
  const leaseMs = getIndexLeaseMs()
  return {
    indexRunId: randomUUID(),
    indexStartedAt: now.toISOString(),
    indexLeaseUntil: new Date(now.getTime() + leaseMs).toISOString(),
    lastIndexHeartbeatAt: now.toISOString(),
    indexAttempts: attemptIndex,
  }
}
