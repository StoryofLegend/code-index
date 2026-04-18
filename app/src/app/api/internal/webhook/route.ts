import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import { parseWebhookBody } from '@/types/api'

export async function POST(request: Request): Promise<Response> {
  // 1. Authenticate via shared secret
  const secret = request.headers.get('x-webhook-secret')
  if (!process.env.WEBHOOK_SECRET || secret !== process.env.WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  // 2. Parse body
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

  // 3. Build update payload
  const updateData: Record<string, unknown> = {
    status: body.status,
    progress: body.progress ?? 0,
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

  // 4. Update repository document
  const payload = await getPayload({ config })

  await payload.update({
    collection: 'repositories',
    id: body.repo_id,
    data: updateData,
    overrideAccess: true,
  })

  return NextResponse.json({ ok: true })
}
