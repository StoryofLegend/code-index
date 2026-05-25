import { ExternalLink } from 'lucide-react'

type RepositorySourceLinkProps = {
  githubUrl: string
}

export function RepositorySourceLink({ githubUrl }: RepositorySourceLinkProps) {
  const trimmed = githubUrl.trim()
  if (!trimmed) {
    return null
  }

  return (
    <a
      href={trimmed}
      target="_blank"
      rel="noopener noreferrer"
      title="Apre in una nuova scheda"
      className="inline-flex max-w-full items-start gap-1 text-sm text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
    >
      <span className="break-all">{trimmed}</span>
      <ExternalLink
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500"
        aria-hidden="true"
      />
      <span className="sr-only">(si apre in una nuova scheda)</span>
    </a>
  )
}
