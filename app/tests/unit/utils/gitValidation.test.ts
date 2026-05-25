import { describe, it, expect } from 'vitest'
import {
  getPublicGitRepositoryMetadata,
  isPublicGitRepository,
  isValidGitUrl,
  parseGitUrl,
} from '@/utils/gitValidation'

describe('gitValidation - isValidGitUrl', () => {
  it('restituisce true per un URL GitHub valido con .git finale', () => {
    expect(isValidGitUrl('https://github.com/microsoft/TypeScript.git')).toBe(true)
  })

  it('restituisce true per un URL GitLab valido senza .git finale', () => {
    expect(isValidGitUrl('https://gitlab.com/fskp/code-index')).toBe(true)
  })

  it('restituisce false per una stringa vuota', () => {
    expect(isValidGitUrl('')).toBe(false)
  })

  it('restituisce false per una stringa che non è un URL', () => {
    expect(isValidGitUrl('ciao-mondo')).toBe(false)
  })

  it('restituisce false per un URL non supportato (es. protocollo ftp)', () => {
    expect(isValidGitUrl('ftp://github.com/repo')).toBe(false)
  })

  it('estrae provider, owner e repository da un URL GitHub valido', () => {
    expect(parseGitUrl('https://github.com/microsoft/TypeScript.git')).toEqual({
      provider: 'github',
      owner: 'microsoft',
      repo: 'TypeScript',
    })
  })

  it('verifica con esito positivo un repository pubblico raggiungibile', async () => {
    const fetcher = async () => new Response('{}', { status: 200 })

    await expect(
      isPublicGitRepository('https://github.com/microsoft/TypeScript', fetcher),
    ).resolves.toBe(true)
  })

  it('restituisce false per un repository non trovato o inaccessibile', async () => {
    const fetcher = async () => new Response('{}', { status: 404 })

    await expect(
      isPublicGitRepository('https://github.com/repository-privata/inaccessibile', fetcher),
    ).resolves.toBe(false)
  })

  it('non chiama il servizio esterno se il formato URL non è valido', async () => {
    const fetcher = async () => {
      throw new Error('fetcher should not be called')
    }

    await expect(isPublicGitRepository('ciao-mondo', fetcher)).resolves.toBe(false)
  })

  it('legge la dimensione repository dal payload GitHub', async () => {
    const fetcher = async () => new Response(JSON.stringify({ size: 1234 }), { status: 200 })

    await expect(
      getPublicGitRepositoryMetadata('https://github.com/microsoft/TypeScript', fetcher),
    ).resolves.toEqual({
      isPublic: true,
      sizeKb: 1234,
    })
  })

  it('legge la dimensione repository dal payload GitLab in KB arrotondati', async () => {
    let calledUrl = ''
    const fetcher = async (input: RequestInfo | URL) => {
      calledUrl = String(input)
      return new Response(JSON.stringify({ statistics: { repository_size: 2049 } }), {
        status: 200,
      })
    }

    await expect(
      getPublicGitRepositoryMetadata('https://gitlab.com/gitlab-org/gitlab', fetcher),
    ).resolves.toEqual({
      isPublic: true,
      sizeKb: 3,
    })
    expect(calledUrl).toContain('statistics=true')
  })
})
