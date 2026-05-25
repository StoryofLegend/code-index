import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'

import RepoLayout from '@/components/repos/repo-layout'
import { RepositorySourceLink } from '@/components/repos/repository-source-link'
import type { RepoSummaryData } from '@/components/repos/repo-summary'
import { getAuthSession } from '@/lib/server/auth-session'
import {
  loadInitialChatMessagesForRepoDetailPage,
  loadRepositoryForRepoDetailPage,
} from '@/lib/server/repo-detail-page-data'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ chat?: string }>
}

export default async function RepoDetailPage({ params, searchParams }: Props) {
  const { id } = await params
  const { chat: chatId } = await searchParams
  const [payload, auth] = await Promise.all([getPayload({ config }), getAuthSession()])

  const repo = await loadRepositoryForRepoDetailPage(payload, id)
  if (!repo) {
    notFound()
  }

  const summary = (repo.summary as RepoSummaryData) ?? null

  const userId = auth.isAuthenticated && auth.userId ? Number(auth.userId) : Number.NaN

  const { messages: initialChatMessages, sessionId: initialSessionId } = Number.isNaN(userId)
    ? { messages: [], sessionId: undefined }
    : await loadInitialChatMessagesForRepoDetailPage(payload, {
        userId,
        repoId: repo.id,
        chatId: chatId ?? null,
      })

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-1">
        <p className="text-sm text-slate-500">{repo.owner}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{repo.name}</h1>
        <RepositorySourceLink githubUrl={repo.githubUrl} />
      </header>

      <RepoLayout
        repoId={id}
        initialStatus={repo.status}
        initialSummary={summary}
        initialProgress={repo.progress ?? 0}
        initialIndexingError={repo.errorMessage ?? null}
        isAuthenticated={auth.isAuthenticated}
        initialChatMessages={initialChatMessages}
        initialSessionId={initialSessionId}
      />
    </div>
  )
}
