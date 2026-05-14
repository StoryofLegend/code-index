'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { isValidGitUrl } from '@/utils/gitValidation'

export function apiErrorToMessage(code: string): string {
  switch (code) {
    case 'invalid_url':
      return 'URL non valido. Usa il formato https://github.com/utente/repo'
    case 'repository_not_found':
      return 'Repository non trovata o non pubblica'
    case 'repository_limit_exceeded':
      return 'Hai raggiunto il numero massimo di repository indicizzabili.'
    case 'repository_size_limit_exceeded':
      return 'Repository troppo grande per essere indicizzata.'
    default:
      return "Errore durante l'analisi. Riprova."
  }
}

export default function GitUrlForm() {
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  const handleAnalyze = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!isValidGitUrl(url)) {
      setErrorMessage('URL non valido. Usa il formato https://github.com/utente/repo')
      setStatus('error')
      return
    }

    setStatus('loading')
    setErrorMessage('')

    try {
      const res = await fetch('/api/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })

      if (res.ok) {
        const data = (await res.json()) as { id: number }
        router.push(`/repos/${data.id}`)
        return
      }

      if (res.status === 400) {
        const data = (await res.json()) as { error?: string }
        setErrorMessage(apiErrorToMessage(data.error ?? ''))
        setStatus('error')
        return
      }

      setErrorMessage(apiErrorToMessage(''))
      setStatus('error')
    } catch {
      setErrorMessage(apiErrorToMessage(''))
      setStatus('error')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Carica Repository Git</CardTitle>
        <CardDescription>Inserisci un repository pubblico GitHub o GitLab.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleAnalyze}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              aria-label="URL repository Git"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://github.com/utente/repo"
              required
            />
            <Button type="submit" disabled={status === 'loading'}>
              Analizza
            </Button>
          </div>

          <div aria-live="polite">
            {status === 'loading' && <p className="text-sm text-slate-600">Loading...</p>}
            {status === 'error' && (
              <p className="text-sm text-red-700" role="alert">
                {errorMessage}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
