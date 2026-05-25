// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RepositorySourceLink } from '@/components/repos/repository-source-link'

describe('RepositorySourceLink', () => {
  it('renders a clickable external link with the repository URL', () => {
    const url = 'https://github.com/microsoft/TypeScript'
    render(<RepositorySourceLink githubUrl={url} />)

    const link = screen.getByRole('link', { name: new RegExp(url) })
    expect(link.getAttribute('href')).toBe(url)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.querySelector('svg')).not.toBeNull()
  })

  it('renders nothing when githubUrl is empty or whitespace', () => {
    const { container: empty } = render(<RepositorySourceLink githubUrl="" />)
    expect(empty.innerHTML).toBe('')

    const { container: whitespace } = render(<RepositorySourceLink githubUrl="   " />)
    expect(whitespace.innerHTML).toBe('')
  })

  it('trims surrounding whitespace from href and label', () => {
    const url = 'https://github.com/org/repo'
    render(<RepositorySourceLink githubUrl={`  ${url}  `} />)

    const link = screen.getByRole('link', { name: new RegExp(url) })
    expect(link.getAttribute('href')).toBe(url)
  })
})
