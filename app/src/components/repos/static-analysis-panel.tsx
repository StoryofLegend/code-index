'use client'

import { useState } from 'react'
import { ScanSearch } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

type Target = 'repo' | 'file'

type Props = {
  repoId: string
  disabled?: boolean
  onRequest: (target: Target, filePath?: string) => void
}

export default function StaticAnalysisPanel({ repoId, disabled, onRequest }: Props) {
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<string[]>([])
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [selectedFile, setSelectedFile] = useState('')

  const handleOpenChange = async (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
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
    } else {
      setSelectedFile('')
    }
  }

  const handleWholeRepo = () => {
    setOpen(false)
    onRequest('repo')
  }

  const handleSingleFile = () => {
    if (!selectedFile) return
    setOpen(false)
    onRequest('file', selectedFile)
  }

  return (
    <TooltipProvider delayDuration={300}>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                className="h-8 w-8 shrink-0 p-0 text-slate-500 hover:text-slate-900"
              >
                <ScanSearch className="h-4 w-4" />
                <span className="sr-only">Analisi statica</span>
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">Analisi statica</TooltipContent>
        </Tooltip>
        <PopoverContent align="start" className="w-80">
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-slate-700">
              {"Seleziona il target dell'analisi"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleWholeRepo}>
                Whole Repo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Annulla
              </Button>
            </div>

            {loadingFiles ? (
              <p className="text-xs text-slate-500">Caricamento file…</p>
            ) : files.length > 0 ? (
              <div className="flex flex-col gap-2">
                <select
                  value={selectedFile}
                  onChange={(e) => setSelectedFile(e.target.value)}
                  className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <option value="">Scegli un file…</option>
                  {files.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <Button type="button" size="sm" disabled={!selectedFile} onClick={handleSingleFile}>
                  Analizza file
                </Button>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Nessun file disponibile.</p>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  )
}
