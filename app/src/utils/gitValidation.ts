type GitProvider = 'github' | 'gitlab'

type GitRepositoryUrl = {
  provider: GitProvider
  owner: string
  repo: string
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

const repositoryNamePattern = /^[a-zA-Z0-9_.-]+$/

export type PublicGitRepositoryMetadata = {
  isPublic: boolean
  sizeKb?: number
}

export function parseGitUrl(url: string): GitRepositoryUrl | null {
  try {
    const parsedUrl = new URL(url.trim())
    const host = parsedUrl.hostname.replace(/^www\./, '')
    const pathParts = parsedUrl.pathname.split('/').filter(Boolean)

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return null
    }

    if (host !== 'github.com' && host !== 'gitlab.com') {
      return null
    }

    if (pathParts.length !== 2) {
      return null
    }

    const [owner, rawRepo] = pathParts
    const repo = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo

    if (!repositoryNamePattern.test(owner) || !repositoryNamePattern.test(repo)) {
      return null
    }

    return {
      provider: host === 'github.com' ? 'github' : 'gitlab',
      owner,
      repo,
    }
  } catch {
    return null
  }
}

export function isValidGitUrl(url: string): boolean {
  return parseGitUrl(url) !== null
}

function buildRepositoryApiUrl(repository: GitRepositoryUrl): string {
  if (repository.provider === 'github') {
    return `https://api.github.com/repos/${repository.owner}/${repository.repo}`
  }

  return `https://gitlab.com/api/v4/projects/${encodeURIComponent(
    `${repository.owner}/${repository.repo}`,
  )}?statistics=true`
}

function extractRepositorySizeKb(
  provider: GitProvider,
  data: unknown,
): number | undefined {
  if (!data || typeof data !== 'object') {
    return undefined
  }

  const record = data as Record<string, unknown>

  if (provider === 'github') {
    return typeof record.size === 'number' && Number.isFinite(record.size)
      ? Math.max(0, record.size)
      : undefined
  }

  const statistics =
    record.statistics && typeof record.statistics === 'object'
      ? (record.statistics as Record<string, unknown>)
      : undefined

  const repositorySizeBytes = statistics?.repository_size
  if (typeof repositorySizeBytes === 'number' && Number.isFinite(repositorySizeBytes)) {
    return Math.ceil(Math.max(0, repositorySizeBytes) / 1024)
  }

  return undefined
}

export async function getPublicGitRepositoryMetadata(
  url: string,
  fetcher: Fetcher = fetch,
): Promise<PublicGitRepositoryMetadata> {
  const repository = parseGitUrl(url)

  if (!repository) {
    return { isPublic: false }
  }

  try {
    const response = await fetcher(buildRepositoryApiUrl(repository), { method: 'GET' })
    if (!response.ok) {
      return { isPublic: false }
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      data = null
    }

    return {
      isPublic: true,
      sizeKb: extractRepositorySizeKb(repository.provider, data),
    }
  } catch {
    return { isPublic: false }
  }
}

export async function isPublicGitRepository(
  url: string,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  const metadata = await getPublicGitRepositoryMetadata(url, fetcher)
  return metadata.isPublic
}
