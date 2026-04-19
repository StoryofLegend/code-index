import { Badge } from '@/components/ui'
import type { RepoStatus } from '@/types/repos'

const STATUS_LABELS: Record<RepoStatus, string> = {
  pending: 'In attesa',
  cloning: 'Clonazione',
  summarizing: 'Analisi',
  embedding: 'Indicizzazione',
  ready: 'Pronto',
  error: 'Errore',
}

const STATUS_VARIANTS: Record<RepoStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  cloning: 'warning',
  summarizing: 'warning',
  embedding: 'warning',
  ready: 'success',
  error: 'destructive',
}

export function StatusBadge({ status }: { status: RepoStatus }) {
  return <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>
}
