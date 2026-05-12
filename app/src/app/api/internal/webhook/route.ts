import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import { getIndexLeaseMs } from '@/lib/server/indexingRun'
import { parseWebhookBody } from '@/types/api'

export async function POST(request: Request): Promise<Response> {
  const secret = request.headers.get('x-webhook-secret')
  if (!process.env.WEBHOOK_SECRET || secret !== process.env.WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 })
  }

  const body = parseWebhookBody(rawBody)
  if (!body) {
    return NextResponse.json({ error: 'missing_fields' }, { status: 400 })
  }

  const payload = await getPayload({ config })

  const existing = (await payload.findByID({
    collection: 'repositories',
    id: body.repo_id,
    depth: 0,
    overrideAccess: true,
  })) as {
    id: number
    indexRunId?: string | null
  }

  const docRunId = existing.indexRunId
  if (docRunId) {
    if (!body.index_run_id || body.index_run_id !== docRunId) {
      return NextResponse.json({ ok: true, ignored: true })
    }
  }

  const isTerminal = body.status === 'ready' || body.status === 'error'
  const now = new Date()
  const leaseMs = getIndexLeaseMs()

  const updateData: Record<string, unknown> = {
    status: body.status,
    progress: body.progress ?? 0,
  }

  if (isTerminal) {
    updateData.indexRunId = null
    updateData.indexStartedAt = null
    updateData.indexLeaseUntil = null
    updateData.lastIndexHeartbeatAt = now.toISOString()
  } else {
    updateData.lastIndexHeartbeatAt = now.toISOString()
    updateData.indexLeaseUntil = new Date(now.getTime() + leaseMs).toISOString()
  }

  if (body.status === 'summarizing' && body.commit_id) {
    updateData.commitId = body.commit_id
  }

  if (body.status === 'embedding' && body.summary) {
    updateData.summary = body.summary
  }

  if (body.status === 'error' && body.error_message) {
    updateData.errorMessage = body.error_message
  }

  await payload.update({
    collection: 'repositories',
    id: body.repo_id,
    data: updateData,
    overrideAccess: true,
  })

  return NextResponse.json({ ok: true })
}
