import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getAuthSession } from '@/lib/server/auth-session'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge } from '@/components/repos/status-badge'
import { formatDate, truncate } from '@/lib/utils'

function getSummaryPreview(summary: unknown): string {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return '—'
  const s = summary as Record<string, unknown>
  if (typeof s.description === 'string' && s.description.trim()) {
    return truncate(s.description)
  }
  return '—'
}

export default async function ReposPage() {
  const session = await getAuthSession()

  if (!session.isAuthenticated || !session.userId) {
    redirect('/login')
  }

  const userId = Number(session.userId)
  const payload = await getPayload({ config })

  const { docs: repos } = await payload.find({
    collection: 'repositories',
    where: {
      users: { contains: userId },
    },
    sort: '-createdAt',
    depth: 0,
    overrideAccess: true,
  })

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Le tue repository</h1>
        <p className="text-sm text-slate-500">
          {repos.length === 0
            ? 'Nessuna repository indicizzata.'
            : `${repos.length} repositor${repos.length === 1 ? 'y' : 'ies'} trovate.`}
        </p>
      </div>

      {repos.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-12 text-center">
          <p className="text-sm text-slate-500">
            Inizia dalla{' '}
            <Link href="/" className="font-medium text-blue-600 underline underline-offset-2">
              homepage
            </Link>{' '}
            inserendo l&apos;URL di un repository Git.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {repos.map((repo) => (
            <Link key={repo.id} href={`/repos/${repo.id}`} className="group block">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs text-slate-500">{repo.owner}</p>
                      <CardTitle className="truncate text-base">{repo.name}</CardTitle>
                    </div>
                    <StatusBadge status={repo.status} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="line-clamp-2 text-sm text-slate-600">
                    {getSummaryPreview(repo.summary)}
                  </p>
                  <p className="text-xs text-slate-400">{formatDate(repo.createdAt)}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
