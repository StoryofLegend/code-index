import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import { getAuthSession } from '@/lib/server/auth-session'

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  // 1. Auth
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const userId = Number(session.userId)
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { id } = await params

  const payload = await getPayload({ config })

  // 2. Find repository — findByID throws when not found, so we catch it
  const repo = await payload
    .findByID({ collection: 'repositories', id, depth: 0, overrideAccess: true })
    .catch(() => null)

  if (!repo) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  // 3. Check user is in the list
  const currentUserIds = ((repo.users ?? []) as (number | { id: number })[]).map((u) =>
    typeof u === 'number' ? u : u.id,
  )

  if (!currentUserIds.includes(userId)) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  // 4. Remove user from list — the document is preserved for other users
  const updatedUsers = currentUserIds.filter((uid) => uid !== userId)

  await payload.update({
    collection: 'repositories',
    id,
    data: { users: updatedUsers },
    overrideAccess: true,
  })

  return new Response(null, { status: 204 })
}
