'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChat, type Message } from '@ai-sdk/react'
import { ArrowUp } from 'lucide-react'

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
  const [sessionId, setSessionId] = useState<string | undefined>(initialSessionId)
  const bottomRef = useRef<HTMLDivElement>(null)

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streaming])

  const onFormSubmit = useCallback(
    (e: React.SubmitEvent<HTMLFormElement>) => {
      e.preventDefault()
      if (submitDisabled) return
      void handleSubmit(e)
    },
    [handleSubmit, submitDisabled],
  )

  const onInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        if (!submitDisabled) {
          e.currentTarget.form?.requestSubmit()
        }
      }
    },
    [submitDisabled],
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
          <li className="text-sm text-slate-500">
            Scrivi una domanda sul codice quando la repository è pronta.
          </li>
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
        <div ref={bottomRef} aria-hidden="true" />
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

      <form onSubmit={onFormSubmit}>
        <label htmlFor={`chat-input-${repoId}`} className="sr-only">
          Messaggio
        </label>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-sm focus-within:ring-2 focus-within:ring-slate-400">
          <StaticAnalysisPanel
            repoId={repoId}
            disabled={sendBlocked}
            onRequest={(target, filePath) => {
              console.log('static analysis requested', { target, filePath })
            }}
          />
          <input
            id={`chat-input-${repoId}`}
            type="text"
            value={input}
            onChange={handleInputChange}
            onKeyDown={onInputKeyDown}
            disabled={sendBlocked}
            placeholder="Scrivi una domanda sul codice…"
            className="min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed disabled:text-slate-500"
          />
          <Button
            type="submit"
            size="sm"
            disabled={submitDisabled}
            className="h-8 w-8 shrink-0 rounded-lg p-0"
            aria-label="Invia messaggio"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  )
}
