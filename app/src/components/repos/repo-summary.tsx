import { Skeleton } from '@/components/ui'

export type RepoSummaryData = {
  description?: string
  languages?: string[]
  entryPoints?: string[]
  keyDependencies?: string[]
  architecture?: string
  folderStructure?: string
  [key: string]: unknown
}

function SummarySection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</h3>
      <div className="text-sm text-slate-800">{children}</div>
    </div>
  )
}

function SummarySkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  )
}

type RepoSummaryProps = {
  summary: RepoSummaryData | null | undefined
}

export default function RepoSummary({ summary }: RepoSummaryProps) {
  if (!summary) {
    return <SummarySkeleton />
  }

  return (
    <div className="space-y-6">
      {summary.description && (
        <SummarySection label="Descrizione">
          <p>{summary.description}</p>
        </SummarySection>
      )}

      {summary.languages && summary.languages.length > 0 && (
        <SummarySection label="Linguaggi">
          <div className="flex flex-wrap gap-2">
            {summary.languages.map((lang) => (
              <span
                key={lang}
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
              >
                {lang}
              </span>
            ))}
          </div>
        </SummarySection>
      )}

      {summary.entryPoints && summary.entryPoints.length > 0 && (
        <SummarySection label="Entry point">
          <ul className="space-y-0.5">
            {summary.entryPoints.map((ep) => (
              <li key={ep} className="font-mono text-xs text-slate-700">
                {ep}
              </li>
            ))}
          </ul>
        </SummarySection>
      )}

      {summary.keyDependencies && summary.keyDependencies.length > 0 && (
        <SummarySection label="Dipendenze chiave">
          <div className="flex flex-wrap gap-2">
            {summary.keyDependencies.map((dep) => (
              <span
                key={dep}
                className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700"
              >
                {dep}
              </span>
            ))}
          </div>
        </SummarySection>
      )}

      {summary.architecture && (
        <SummarySection label="Pattern architetturale">
          <p>{summary.architecture}</p>
        </SummarySection>
      )}

      {summary.folderStructure && (
        <SummarySection label="Struttura cartelle">
          <pre className="overflow-x-auto rounded bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700">
            {summary.folderStructure}
          </pre>
        </SummarySection>
      )}
    </div>
  )
}
