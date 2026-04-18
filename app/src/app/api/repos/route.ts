import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import { getAuthSession } from '@/lib/server/auth-session'
import { parseGitUrl, isPublicGitRepository } from '@/utils/gitValidation'
import type { IndexJobPayload } from '@/types/api'


function getOrigin(request: Request): string {
  const { protocol, host } = new URL(request.url)
  return `${protocol}//${host}`
}

function resolveUserIds(raw: unknown[]): number[] {
  return raw.map((u) => (typeof u === 'number' ? u : (u as { id: number }).id))
}

function fireIndexJob(_origin: string, jobPayload: IndexJobPayload): void {
  const ragUrl = process.env.RAG_SERVICE_URL
  if (!ragUrl) return

  fetch(`${ragUrl}/index`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(jobPayload),
  }).catch((err: unknown) => console.error('[RAG] /index call failed:', err))
}


export async function POST(request: Request): Promise<Response> {
  // 1. Auth
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const userId = Number(session.userId)
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  // 2. Parse & validate body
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

  const isPublic = await isPublicGitRepository(url)
  if (!isPublic) {
    return NextResponse.json({ error: 'repository_not_found' }, { status: 400 })
  }

  // 3. Deduplication
  const payload = await getPayload({ config })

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
    const repo = existing.docs[0]
    const userIds = resolveUserIds((repo.users ?? []) as unknown[])

    if (!userIds.includes(userId)) {
      await payload.update({
        collection: 'repositories',
        id: repo.id,
        data: { users: [...userIds, userId] },
        overrideAccess: true,
      })
    }

    return NextResponse.json(
      { id: repo.id, owner: repo.owner, name: repo.name, status: repo.status },
      { status: 200 },
    )
  }

  // 4. Create new repo & start indexing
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
    },
    overrideAccess: true,
  })

  fireIndexJob(getOrigin(request), {
    repo_id: newRepo.id,
    git_url: url,
    webhook_url: `${getOrigin(request)}/api/internal/webhook`,
    webhook_secret: process.env.WEBHOOK_SECRET ?? '',
  })

  return NextResponse.json(
    { id: newRepo.id, owner: newRepo.owner, name: newRepo.name, status: newRepo.status },
    { status: 201 },
  )
}
