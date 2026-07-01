'use client'

import { useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription, Progress } from '@/components/ui'
import type { RepoStatus } from '@/types/repos'
import type { RepoSummaryData } from './repo-summary'

type StepKey = 'pending' | 'cloning' | 'summarizing' | 'embedding' | 'ready'

type StepState = 'waiting' | 'active' | 'done'

const STATUS_ORDER: RepoStatus[] = ['pending', 'cloning', 'summarizing', 'embedding', 'ready']

const STEP_LABELS: Record<StepKey, string> = {
  pending: 'Repository trovata',
  cloning: 'Clonazione completata',
  summarizing: 'Analisi del codice in corso',
  embedding: 'Chunking e vettorializzazione',
  ready: 'Pronto',
}

const STEPS: StepKey[] = ['pending', 'cloning', 'summarizing', 'embedding', 'ready']

export function stepStateFromStatus(currentStatus: RepoStatus, stepKey: StepKey): StepState {
  if (currentStatus === 'error') {
    const stepIndex = STEPS.indexOf(stepKey)
    // We only know for sure the flow started, so keep the first step done.
    return stepIndex === 0 ? 'done' : 'waiting'
  }

  const currentIndex = STATUS_ORDER.indexOf(currentStatus)
  const stepIndex = STEPS.indexOf(stepKey)

  if (stepIndex < currentIndex) return 'done'
  if (stepIndex === currentIndex) return currentStatus === 'ready' ? 'done' : 'active'
  return 'waiting'
}

type SseEvent = {
  status: RepoStatus
  progress?: number
  summary?: RepoSummaryData
  errorMessage?: string
}

type ProgressStepperProps = {
  repoId: string
  initialStatus: RepoStatus
  initialProgress?: number
  initialSummary?: RepoSummaryData | null
  onSummaryReceived?: (summary: RepoSummaryData) => void
  /** Notifica il layout quando cambia lo stato di indicizzazione (per mostrare chat o errori). */
  onStatusChange?: (status: RepoStatus, details?: { errorMessage?: string }) => void
}

const TERMINAL_STATUSES = new Set<RepoStatus>(['ready', 'error'])
const HIDDEN_INITIAL_STATUSES = new Set<RepoStatus>(['ready'])

function clampProgress(value: number): number {
  return Math.min(100, Math.max(0, value))
}

export default function ProgressStepper({
  repoId,
  initialStatus,
  initialProgress = 0,
  initialSummary,
  onSummaryReceived,
  onStatusChange,
}: ProgressStepperProps) {
  const [status, setStatus] = useState<RepoStatus>(initialStatus)
  const [embeddingProgress, setEmbeddingProgress] = useState<number>(clampProgress(initialProgress))
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [visible, setVisible] = useState(!HIDDEN_INITIAL_STATUSES.has(initialStatus))

  useEffect(() => {
    if (initialSummary && onSummaryReceived) {
      onSummaryReceived(initialSummary)
    }
  }, [initialSummary, onSummaryReceived])

  useEffect(() => {
    if (TERMINAL_STATUSES.has(initialStatus)) return

    const source = new EventSource(`/api/repos/${repoId}/progress`)

    source.addEventListener('status', (e: MessageEvent) => {
      const data = JSON.parse(e.data as string) as SseEvent

      setStatus(data.status)
      onStatusChange?.(data.status, {
        errorMessage: data.errorMessage,
      })

      if (typeof data.progress === 'number') {
        setEmbeddingProgress(clampProgress(data.progress))
      }

      if (data.summary && onSummaryReceived) {
        onSummaryReceived(data.summary)
      }

      if (data.errorMessage) {
        setErrorMessage(data.errorMessage)
      }

      if (TERMINAL_STATUSES.has(data.status)) {
        source.close()
        if (data.status === 'ready') {
          // Brief delay so user sees the terminal state before stepper hides.
          setTimeout(() => setVisible(false), 2000)
        }
      }
    })

    source.onerror = () => {
      source.close()
    }

    return () => {
      source.close()
    }
  }, [repoId, initialStatus, onSummaryReceived, onStatusChange])

  if (!visible) return null

  return (
    <div className="space-y-4">
      {status === 'error' && errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>
            <span className="font-semibold">Errore: </span>
            {errorMessage}
          </AlertDescription>
        </Alert>
      )}

      <ol className="space-y-3">
        {STEPS.map((stepKey) => {
          const state = stepStateFromStatus(status, stepKey)
          const showEmbeddingProgress = stepKey === 'embedding' && state === 'active'
          return (
            <li key={stepKey} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                <StepIcon state={state} />
                <span
                  className={cn('text-sm', {
                    'font-medium text-slate-900': state === 'active',
                    'text-slate-500': state === 'waiting',
                    'text-slate-700': state === 'done',
                  })}
                >
                  {STEP_LABELS[stepKey]}
                </span>
                {showEmbeddingProgress && (
                  <span className="ml-auto text-xs text-blue-500">{embeddingProgress}%</span>
                )}
              </div>
              {showEmbeddingProgress && (
                <Progress
                  value={embeddingProgress}
                  className="ml-8 h-1.5 bg-slate-100 [&>div]:bg-blue-500"
                  aria-label="Avanzamento vettorializzazione"
                />
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function StepIcon({ state }: { state: StepState }) {
  if (state === 'done') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500 text-white">
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
    )
  }

  if (state === 'active') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-blue-500">
        <Loader2 className="h-3 w-3 animate-spin text-blue-500" />
      </span>
    )
  }

  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-slate-300" />
  )
}
