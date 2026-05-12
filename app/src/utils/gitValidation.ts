type GitProvider = 'github' | 'gitlab'

type GitRepositoryUrl = {
  provider: GitProvider
  owner: string
  repo: string
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

const repositoryNamePattern = /^[a-zA-Z0-9_.-]+$/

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

export async function isPublicGitRepository(
  url: string,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  const repository = parseGitUrl(url)

  if (!repository) {
    return false
  }

  const apiUrl =
    repository.provider === 'github'
      ? `https://api.github.com/repos/${repository.owner}/${repository.repo}`
      : `https://gitlab.com/api/v4/projects/${encodeURIComponent(
          `${repository.owner}/${repository.repo}`,
        )}`

  try {
    const response = await fetcher(apiUrl, { method: 'GET' })
    return response.ok
  } catch {
    return false
  }
}
