import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import RepoLayout from '@/components/repos/repo-layout'
import type { RepoSummaryData } from '@/components/repos/repo-summary'

type Props = {
  params: Promise<{ id: string }>
}

export default async function RepoDetailPage({ params }: Props) {
  const { id } = await params
  const payload = await getPayload({ config })

  let repo
  try {
    repo = await payload.findByID({
      collection: 'repositories',
      id: Number(id),
      depth: 0,
      overrideAccess: true,
    })
  } catch {
    notFound()
  }

  if (!repo) {
    notFound()
  }

  const summary = (repo.summary as RepoSummaryData) ?? null

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-1">
        <p className="text-sm text-slate-500">{repo.owner}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{repo.name}</h1>
      </header>

      <RepoLayout
        repoId={id}
        initialStatus={repo.status}
        initialSummary={summary}
        initialProgress={repo.progress ?? 0}
      />
    </div>
  )
}
