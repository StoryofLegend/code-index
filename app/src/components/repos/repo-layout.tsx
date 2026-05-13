'use client'

import { useState } from 'react'
import type { RepoStatus } from '@/types/repos'
import ProgressStepper from './progress-stepper'
import RepoSummary, { type RepoSummaryData } from './repo-summary'

type RepoLayoutProps = {
  repoId: string
  initialStatus: RepoStatus
  initialSummary: RepoSummaryData | null
  initialProgress?: number
}

export default function RepoLayout({ repoId, initialStatus, initialSummary, initialProgress }: RepoLayoutProps) {
  const [summary, setSummary] = useState<RepoSummaryData | null>(initialSummary)

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <section>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Resoconto</h2>
        <RepoSummary summary={summary} />
      </section>

      <section>
        <ProgressStepper
          repoId={repoId}
          initialStatus={initialStatus}
          initialSummary={initialSummary}
          initialProgress={initialProgress}
          onSummaryReceived={setSummary}
        />
      </section>
    </div>
  )
}
