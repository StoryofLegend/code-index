import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import {
  isIndexingInProgress,
  isRunStale,
  newRunState,
} from '@/lib/server/indexingRun'
import { getAuthSession } from '@/lib/server/auth-session'
import type { Repository } from '@/payload-types'
import { getPublicGitRepositoryMetadata, parseGitUrl } from '@/utils/gitValidation'
import type { IndexJobPayload } from '@/types/api'

const DEFAULT_MAX_REPOSITORIES_PER_USER = 10
const DEFAULT_MAX_REPOSITORY_SIZE_KB = 512 * 1024

function getOrigin(request: Request): string {
  const { protocol, host } = new URL(request.url)
  return `${protocol}//${host}`
}

function getPositiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw == null || raw.trim() === '') {
    return fallback
  }

  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function getMaxRepositoriesPerUser(): number {
  return getPositiveIntegerEnv(
    'INDEX_MAX_REPOSITORIES_PER_USER',
    DEFAULT_MAX_REPOSITORIES_PER_USER,
  )
}

function getMaxRepositorySizeKb(): number {
  return getPositiveIntegerEnv('INDEX_MAX_REPOSITORY_SIZE_KB', DEFAULT_MAX_REPOSITORY_SIZE_KB)
}

function resolveUserIds(users: Repository['users']): number[] {
  if (!users || !Array.isArray(users)) {
    return []
  }
  return users.flatMap((u) => {
    if (typeof u === 'number') return [u]
    if (u && typeof u === 'object' && 'id' in u && typeof u.id === 'number') return [u.id]
    return []
  })
}

function fireIndexJob(jobPayload: IndexJobPayload): void {
  const ragUrl = process.env.RAG_SERVICE_URL
  if (!ragUrl) {
    console.warn('[RAG] Skipping /index call: RAG_SERVICE_URL is not configured.')
    return
  }

  const target = `${ragUrl}/index`
  console.info('[RAG] Enqueue indexing job', {
    repo_id: jobPayload.repo_id,
    git_url: jobPayload.git_url,
    index_run_id: jobPayload.index_run_id,
    target,
  })

  fetch(target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(jobPayload),
  })
    .then((res) => {
      if (!res.ok) {
        console.error('[RAG] /index returned non-OK status:', res.status)
        return
      }
      console.info('[RAG] /index accepted job:', res.status)
    })
    .catch((err: unknown) => console.error('[RAG] /index call failed:', err))
}

type RepoResponse = {
  id: number
  owner: string
  name: string
  status: Repository['status']
  indexRunId?: string
}

function buildIndexPayload(
  origin: string,
  repoId: number,
  gitUrl: string,
  indexRunId: string,
): IndexJobPayload {
  return {
    repo_id: repoId,
    git_url: gitUrl,
    webhook_url: `${origin}/api/internal/webhook`,
    webhook_secret: process.env.WEBHOOK_SECRET ?? '',
    index_run_id: indexRunId,
  }
}

function toRepoResponse(repo: Repository, fallbackRunId?: string): RepoResponse {
  return {
    id: repo.id,
    owner: repo.owner,
    name: repo.name,
    status: repo.status,
    ...(repo.indexRunId ? { indexRunId: repo.indexRunId } : {}),
    ...(!repo.indexRunId && fallbackRunId ? { indexRunId: fallbackRunId } : {}),
  }
}

async function attachUserAndReloadRepo(
  payload: Awaited<ReturnType<typeof getPayload>>,
  repo: Repository,
  userId: number,
): Promise<Repository> {
  const userIds = resolveUserIds(repo.users)

  if (!userIds.includes(userId)) {
    await payload.update({
      collection: 'repositories',
      id: repo.id,
      data: { users: [...userIds, userId] },
      overrideAccess: true,
    })
  }

  return payload.findByID({
    collection: 'repositories',
    id: repo.id,
    depth: 0,
    overrideAccess: true,
  })
}

async function canAttachAnotherRepository(
  payload: Awaited<ReturnType<typeof getPayload>>,
  userId: number,
): Promise<boolean> {
  const maxRepositories = getMaxRepositoriesPerUser()
  const currentRepositories = await payload.find({
    collection: 'repositories',
    where: {
      users: { contains: userId },
    },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })

  return currentRepositories.totalDocs < maxRepositories
}

async function rejectIfUserRepositoryLimitExceeded(
  payload: Awaited<ReturnType<typeof getPayload>>,
  userId: number,
): Promise<Response | null> {
  const maxRepositories = getMaxRepositoriesPerUser()
  const canAttach = await canAttachAnotherRepository(payload, userId)

  if (canAttach) {
    return null
  }

  console.warn('[SECURITY] Blocking indexing: user repository limit exceeded', {
    userId,
    maxRepositories,
  })

  return NextResponse.json({ error: 'repository_limit_exceeded' }, { status: 400 })
}

export async function POST(request: Request): Promise<Response> {
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const userId = Number(session.userId)
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 })
  }

  const url =
    rawBody && typeof rawBody === 'object' && 'url' in rawBody
      ? String((rawBody as Record<string, unknown>).url)
      : ''

  const parsed = parseGitUrl(url)
  if (!parsed) {
    return NextResponse.json({ error: 'invalid_url' }, { status: 400 })
  }

  const repositoryMetadata = await getPublicGitRepositoryMetadata(url)
  if (!repositoryMetadata.isPublic) {
    return NextResponse.json({ error: 'repository_not_found' }, { status: 400 })
  }

  const maxRepositorySizeKb = getMaxRepositorySizeKb()
  if (
    typeof repositoryMetadata.sizeKb === 'number' &&
    repositoryMetadata.sizeKb > maxRepositorySizeKb
  ) {
    console.warn('[SECURITY] Blocking indexing: repository size limit exceeded', {
      userId,
      gitUrl: url,
      sizeKb: repositoryMetadata.sizeKb,
      maxRepositorySizeKb,
    })
    return NextResponse.json({ error: 'repository_size_limit_exceeded' }, { status: 400 })
  }

  const payload = await getPayload({ config })
  const origin = getOrigin(request)
  const now = new Date()

  const existing = await payload.find({
    collection: 'repositories',
    where: {
      and: [{ owner: { equals: parsed.owner } }, { name: { equals: parsed.repo } }],
    },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })

  if (existing.docs.length > 0) {
    const existingRepo = existing.docs[0] as Repository
    if (!resolveUserIds(existingRepo.users).includes(userId)) {
      const limitResponse = await rejectIfUserRepositoryLimitExceeded(payload, userId)
      if (limitResponse) {
        return limitResponse
      }
    }

    const repo = await attachUserAndReloadRepo(payload, existingRepo, userId)

    if (repo.status === 'ready') {
      return NextResponse.json(toRepoResponse(repo), { status: 200 })
    }

    const inProgress = isIndexingInProgress(repo.status)
    const stale = isRunStale(
      {
        status: repo.status,
        indexRunId: repo.indexRunId,
        indexStartedAt: repo.indexStartedAt,
        indexLeaseUntil: repo.indexLeaseUntil,
      },
      now,
    )

    if (inProgress && !stale) {
      return NextResponse.json(toRepoResponse(repo), { status: 200 })
    }

    const shouldStartOrRestart = (inProgress && stale) || repo.status === 'error'
    if (shouldStartOrRestart) {
      const nextAttempt = (repo.indexAttempts ?? 0) + 1
      const run = newRunState(nextAttempt)
      await payload.update({
        collection: 'repositories',
        id: repo.id,
        data: {
          status: 'pending',
          progress: 0,
          errorMessage: null,
          ...run,
        },
        overrideAccess: true,
      })

      fireIndexJob(buildIndexPayload(origin, repo.id, url, run.indexRunId))

      const updated = await payload.findByID({
        collection: 'repositories',
        id: repo.id,
        depth: 0,
        overrideAccess: true,
      })

      return NextResponse.json(toRepoResponse(updated, run.indexRunId), { status: 200 })
    }
  }

  const limitResponse = await rejectIfUserRepositoryLimitExceeded(payload, userId)
  if (limitResponse) {
    return limitResponse
  }

  const run = newRunState(1)
  const newRepo = await payload.create({
    collection: 'repositories',
    data: {
      githubUrl: url,
      owner: parsed.owner,
      name: parsed.repo,
      status: 'pending',
      progress: 0,
      createdBy: userId,
      users: [userId],
      ...run,
    },
    overrideAccess: true,
  })

  fireIndexJob(buildIndexPayload(origin, newRepo.id, url, run.indexRunId))

  return NextResponse.json(toRepoResponse(newRepo, run.indexRunId), { status: 201 })
}
