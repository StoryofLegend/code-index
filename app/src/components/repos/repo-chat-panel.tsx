'use client'

import { useCallback, useMemo, useState } from 'react'
import { useChat, type Message } from '@ai-sdk/react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import MarkdownMessage from './markdown-message'

import StaticAnalysisPanel from '@/components/repos/static-analysis-panel'
import type { StaticAnalysisEnrichedResult } from '@/types/static-analysis'

type StaticAnalysisState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'done'; result: StaticAnalysisEnrichedResult }


type RepoChatPanelProps = {
  repoId: string
  isAuthenticated: boolean
  initialMessages?: Message[]
  /** Blocca invio e input (repo non ready o errore indicizzazione). */
  forceDisabled?: boolean
  forceDisabledMessage?: string
}

export default function RepoChatPanel({
  repoId,
  isAuthenticated,
  initialMessages = [],
  forceDisabled = false,
  forceDisabledMessage,
}: RepoChatPanelProps) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [analysisState, setAnalysisState] = useState<StaticAnalysisState>({ status: 'idle' })

  const chatBody = useMemo(() => (sessionId ? { sessionId } : {}), [sessionId])

  const { messages, input, handleInputChange, handleSubmit, error, reload, status, stop } = useChat({
    api: `/api/repos/${repoId}/chat`,
    credentials: 'include',
    initialMessages,
    body: chatBody,
    onResponse: (response) => {
      const sid = response.headers.get('x-chat-session-id')
      if (sid) setSessionId(sid)
    },
  })

  const streaming = status === 'submitted' || status === 'streaming'
  const analysisLoading = analysisState.status === 'loading'
  const sendBlocked = forceDisabled || !isAuthenticated || streaming || analysisLoading
  const trimmed = input.trim()
  const submitDisabled = sendBlocked || trimmed.length === 0

  const onFormSubmit = useCallback(
    (e: React.SubmitEvent<HTMLFormElement>) => {
      e.preventDefault()
      if (submitDisabled) return
      void handleSubmit(e)
    },
    [handleSubmit, submitDisabled],
  )

  // Criterio 1, 2, 3 — invia richiesta al backend
  const handleAnalysisRequest = useCallback(
    async (target: 'repo' | 'file', filePath?: string) => {
      // Criterio 7 — validazione lato frontend
      if (target === 'file' && !filePath) {
        setAnalysisState({ status: 'error', code: 'file_path_required' })
        return
      }

      // Criterio 5 — prevenzione invii duplicati
      if (analysisState.status === 'loading') return

      // Criterio 4 — stato di caricamento
      setAnalysisState({ status: 'loading' })

      try {
        const body: Record<string, unknown> = {
          messages: [{ role: 'user', content: '' }],
          staticAnalysis: { target, ...(filePath ? { filePath } : {}) },
        }

        const res = await fetch(`/api/repos/${repoId}/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(body),
        })

        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          setAnalysisState({ status: 'error', code: data.error ?? 'unknown_error' })
          return
        }

        // Criterio 6 — visualizza il risultato
        const result: StaticAnalysisEnrichedResult = await res.json()
        setAnalysisState({ status: 'done', result })
      } catch {
        setAnalysisState({ status: 'error', code: 'network_error' })
      }
    },
    [repoId, analysisState.status],
  )

  
  if (!isAuthenticated) {
    return (
      <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        Accedi per usare la chat su questa repository.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {forceDisabled && forceDisabledMessage && (
        <Alert variant="destructive">
          <AlertDescription>{forceDisabledMessage}</AlertDescription>
        </Alert>
      )}

      <ul className="max-h-[min(420px,50vh)] space-y-3 overflow-y-auto rounded-md border border-slate-200 bg-white p-3">
        {messages.length === 0 && (
          <li className="text-sm text-slate-500">Scrivi una domanda sul codice quando la repository è pronta.</li>
        )}
        {messages.map((m) => (
          <li
            key={m.id}
            className={m.role === 'user' ? 'ml-8 rounded-lg bg-slate-100 px-3 py-2 text-sm' : 'mr-8 text-sm'}
          >
            <span className="mb-1 block text-xs font-medium uppercase text-slate-500">
              {m.role === 'user' ? 'Tu' : 'Assistente'}
            </span>
            {m.role === 'assistant' ? (
              <MarkdownMessage content={m.content} />
            ) : (
              <div className="whitespace-pre-wrap text-slate-900">{m.content}</div>
            )}
          </li>
        ))}

        {/* Criterio 4 — loading visibile in chat */}
        {analysisState.status === 'loading' && (
          <li className="mr-8 text-sm text-slate-500" aria-live="polite">
            Analisi statica in corso…
          </li>
        )}

        {/* Criterio 8 — errore analisi */}
        {analysisState.status === 'error' && (
          <li className="mr-8 text-sm">
            <Alert variant="destructive">
              <AlertDescription className="flex flex-col gap-2">
                <span>Errore durante l'analisi: {analysisState.code}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAnalysisState({ status: 'idle' })}
                >
                  Chiudi
                </Button>
              </AlertDescription>
            </Alert>
          </li>
        )}

        {/* Criterio 6 — risultato analisi in chat */}
        {analysisState.status === 'done' && (
          <li className="mr-8 text-sm">
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="mb-2 font-medium text-slate-900">{analysisState.result.summary}</p>
              <p className="mb-3 text-xs text-slate-500">
                {analysisState.result.analyzedFiles} file · {analysisState.result.analyzedLines} righe analizzate
              </p>
              {analysisState.result.findings.length > 0 && (
                <ul className="space-y-3">
                  {analysisState.result.findings.map((f, i) => (
                    <li key={i} className="rounded-md border border-slate-100 bg-slate-50 p-2">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-xs font-semibold uppercase ${
                          f.severity === 'critical' ? 'text-red-600' :
                          f.severity === 'high' ? 'text-orange-500' :
                          f.severity === 'medium' ? 'text-yellow-600' : 'text-slate-500'
                        }`}>{f.severity}</span>
                        <span className="text-xs text-slate-500">{f.filePath}:{f.line}</span>
                      </div>
                      <p className="text-xs text-slate-700 mb-1">{f.explanation}</p>
                      <p className="text-xs text-slate-500 italic">{f.suggestedFix}</p>
                    </li>
                  ))}
                </ul>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={() => setAnalysisState({ status: 'idle' })}
              >
                Chiudi report
              </Button>
            </div>
          </li>
        )}


        {streaming && (
          <li className="mr-8 text-sm text-slate-500" aria-live="polite">
            Generazione risposta in corso…
          </li>
        )}
      </ul>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-2">
            <span>{error.message || 'Si è verificato un errore durante la richiesta.'}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => reload()}>
                Riprova
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => stop()}>
                Interrompi
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
     

     <StaticAnalysisPanel
      repoId={repoId}
      disabled={sendBlocked}
      onRequest={(target, filePath) => {
        console.log('static analysis requested', { target, filePath })
      }}
      />
      
      <form onSubmit={onFormSubmit} className="flex flex-col gap-2">
        <label htmlFor={`chat-input-${repoId}`} className="sr-only">
          Messaggio
        </label>
        <textarea
          id={`chat-input-${repoId}`}
          value={input}
          onChange={handleInputChange}
          disabled={sendBlocked}
          rows={3}
          placeholder="Scrivi una domanda sul codice…"
          className="w-full resize-y rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={submitDisabled}>
            Invia
          </Button>
        </div>
      </form>
    </div>
  )
}
