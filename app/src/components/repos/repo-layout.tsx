'use client'

import { useCallback, useState } from 'react'
import type { Message } from 'ai'

import { Alert, AlertDescription } from '@/components/ui/alert'
import type { RepoStatus } from '@/types/repos'
import ProgressStepper from './progress-stepper'
import RepoSummary, { type RepoSummaryData } from './repo-summary'
import RepoChatPanel from './repo-chat-panel'

type RepoLayoutProps = {
  repoId: string
  initialStatus: RepoStatus
  initialSummary: RepoSummaryData | null
  initialProgress?: number
  initialIndexingError?: string | null
  isAuthenticated: boolean
  initialChatMessages: Message[]
  initialSessionId?: string
}

export default function RepoLayout({
  repoId,
  initialStatus,
  initialSummary,
  initialProgress,
  initialIndexingError,
  isAuthenticated,
  initialChatMessages,
  initialSessionId,
}: RepoLayoutProps) {
  const [summary, setSummary] = useState<RepoSummaryData | null>(initialSummary)
  const [repoStatus, setRepoStatus] = useState<RepoStatus>(initialStatus)
  const [showIndexingStepper, setShowIndexingStepper] = useState(
    initialStatus === 'pending' ||
      initialStatus === 'cloning' ||
      initialStatus === 'summarizing' ||
      initialStatus === 'embedding',
  )
  const [indexingErrorDetail, setIndexingErrorDetail] = useState<string | null>(
    initialStatus === 'error' ? (initialIndexingError ?? null) : null,
  )

  const handleIndexingStatus = useCallback(
    (status: RepoStatus, details?: { errorMessage?: string }) => {
      setRepoStatus(status)

      if (status === 'error' && details?.errorMessage) {
        setIndexingErrorDetail(details.errorMessage)
      }

      if (status === 'ready') {
        setTimeout(() => setShowIndexingStepper(false), 2000)
        return
      }

      setShowIndexingStepper(
        status === 'pending' ||
          status === 'cloning' ||
          status === 'summarizing' ||
          status === 'embedding',
      )
    },
    [],
  )

  const chatDisabledHint =
    repoStatus === 'error'
      ? 'La repository non è interrogabile finché l’indicizzazione non va a buon fine.'
      : 'La repository non è ancora pronta: attendi il completamento dell’indicizzazione.'

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <section>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Resoconto</h2>
        <RepoSummary summary={summary} />
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Chat</h2>
        {repoStatus === 'ready' && !showIndexingStepper ? (
          <RepoChatPanel
            repoId={repoId}
            isAuthenticated={isAuthenticated}
            initialMessages={initialChatMessages}
            initialSessionId={initialSessionId}
          />
        ) : (
          <>
            {repoStatus === 'error' && (
              <Alert variant="destructive" className="mb-4">
                <AlertDescription>
                  <span className="font-semibold">Repository non interrogabile. </span>
                  {indexingErrorDetail ??
                    initialIndexingError ??
                    'Indicizzazione in errore o non completata.'}
                </AlertDescription>
              </Alert>
            )}
            {showIndexingStepper && (
              <ProgressStepper
                repoId={repoId}
                initialStatus={initialStatus}
                initialSummary={initialSummary}
                initialProgress={initialProgress}
                onSummaryReceived={setSummary}
                onStatusChange={handleIndexingStatus}
              />
            )}
            {repoStatus === 'error' && (
              <RepoChatPanel
                repoId={repoId}
                isAuthenticated={isAuthenticated}
                initialMessages={initialChatMessages}
                forceDisabled
                forceDisabledMessage={chatDisabledHint}
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}
