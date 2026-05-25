'use client'

import { useCallback, useMemo, useState } from 'react'
import { useChat, type Message } from '@ai-sdk/react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import MarkdownMessage from './markdown-message'

import StaticAnalysisPanel from '@/components/repos/static-analysis-panel'

type RepoChatPanelProps = {
  repoId: string
  isAuthenticated: boolean
  initialMessages?: Message[]
  /** Blocca invio e input (repo non ready o errore indicizzazione). */
  forceDisabled?: boolean
  forceDisabledMessage?: string
  initialSessionId?: string
}

export default function RepoChatPanel({
  repoId,
  isAuthenticated,
  initialMessages = [],
  forceDisabled = false,
  forceDisabledMessage,
  initialSessionId,
}: RepoChatPanelProps) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)(initialSessionId)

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
  const sendBlocked = forceDisabled || !isAuthenticated || streaming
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
