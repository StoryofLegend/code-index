import type { Payload } from 'payload'

import type { Repository } from '@/payload-types'

/**
 * Verifica che l'utente sia autorizzato sulla repository (campo `users`).
 */
export async function getRepositoryIfUserHasAccess(
  payload: Payload,
  params: { repoId: string; userId: number },
): Promise<Repository | null> {
  const { repoId, userId } = params

  const repo = await payload
    .findByID({
      collection: 'repositories',
      id: repoId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!repo) {
    return null
  }

  const currentUserIds = ((repo.users ?? []) as (number | { id: number })[]).map((u) =>
    typeof u === 'number' ? u : u.id,
  )

  if (!currentUserIds.includes(userId)) {
    return null
  }

  return repo as Repository
}
