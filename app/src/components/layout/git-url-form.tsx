'use client'

import { FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { isPublicGitRepository } from '@/utils/gitValidation'

export default function GitUrlForm() {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')

  const handleAnalyze = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('loading')

    const [isRepositoryPublic] = await Promise.all([
      isPublicGitRepository(url),
      new Promise((resolve) => setTimeout(resolve, 300)),
    ])

    setStatus(isRepositoryPublic ? 'success' : 'error')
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
            {status === 'success' && (
              <p className="text-sm text-green-700">Indicizzazione in corso</p>
            )}
            {status === 'error' && (
              <p className="text-sm text-red-700" role="alert">
                Errore: Repository non trovato o inaccessibile.
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
