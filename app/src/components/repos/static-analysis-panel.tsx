'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'

type Target = 'repo' | 'file'
type PanelState = 'idle' | 'selecting'

type Props = {
  repoId: string
  disabled?: boolean
  onRequest: (target: Target, filePath?: string) => void
}

export default function StaticAnalysisPanel({ repoId, disabled, onRequest }: Props) {
  const [panelState, setPanelState] = useState<PanelState>('idle')
  const [files, setFiles] = useState<string[]>([])
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [selectedFile, setSelectedFile] = useState<string>('')

  const openPanel = async () => {
    setPanelState('selecting')
    setLoadingFiles(true)
    try {
      const res = await fetch(`/api/repos/${repoId}/files`)
      if (res.ok) {
        const data = await res.json()
        setFiles(data.files ?? [])
      }
    } finally {
      setLoadingFiles(false)
    }
  }

  const handleWholeRepo = () => {
    setPanelState('idle')
    onRequest('repo')
  }

  const handleSingleFile = () => {
    if (!selectedFile) return
    setPanelState('idle')
    onRequest('file', selectedFile)
  }

  if (panelState === 'idle') {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={openPanel}
      >
        Analisi statica
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
        <p className="text-sm font-medium text-slate-700">{"Seleziona il target dell'analisi"}</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleWholeRepo}>
          Whole Repo
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSelectedFile(files[0] ?? '')}
          className={selectedFile !== '' || loadingFiles ? 'bg-slate-100' : ''}
        >
          Single File
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setPanelState('idle')}
        >
          Annulla
        </Button>
      </div>

      {(loadingFiles || files.length > 0) && (
        <div className="flex flex-col gap-2">
          {loadingFiles ? (
            <p className="text-xs text-slate-500">Caricamento file…</p>
          ) : (
            <>
              <select
                value={selectedFile}
                onChange={(e) => setSelectedFile(e.target.value)}
                className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <option value="">Scegli un file…</option>
                {files.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                disabled={!selectedFile}
                onClick={handleSingleFile}
              >
                Analizza file
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
