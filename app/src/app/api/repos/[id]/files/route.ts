import { NextResponse } from 'next/server'
import { getAuthSession } from '@/lib/server/auth-session'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getRepositoryIfUserHasAccess } from '@/lib/server/repo-user-access'

const RAG_SERVICE_URL = process.env.RAG_SERVICE_URL ?? 'http://localhost:8000'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getAuthSession()
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const payload = await getPayload({ config })
  const repo = await getRepositoryIfUserHasAccess(payload, {
    repoId: id,
    userId: Number(session.userId),
  })

  if (!repo) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (repo.status !== 'ready') return NextResponse.json({ error: 'repository_not_ready' }, { status: 403 })

  const res = await fetch(`${RAG_SERVICE_URL}/mcp/repos/${id}/files`)
  if (!res.ok) return NextResponse.json({ error: 'rag_service_error' }, { status: 502 })

  const data = await res.json()
  return NextResponse.json(data)
}
