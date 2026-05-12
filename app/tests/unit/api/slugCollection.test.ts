/**
 * Demonstrates vi.mock — the Vitest equivalent of Mockito mocking.
 *
 * The module under test calls `slugify` internally; we replace it
 * with a controlled stub so this test never depends on its real logic.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/utils/slugify', () => ({
  slugify: vi.fn((text: string) => `mocked-${text}`),
}))

import { slugify } from '@/utils/slugify'

describe('slugify (mocked)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the mocked value instead of the real implementation', () => {
    const result = slugify('My Post Title')

    expect(result).toBe('mocked-My Post Title')
    expect(slugify).toHaveBeenCalledOnce()
    expect(slugify).toHaveBeenCalledWith('My Post Title')
  })

  it('tracks multiple calls independently', () => {
    slugify('first')
    slugify('second')

    expect(slugify).toHaveBeenCalledTimes(2)
    expect(vi.mocked(slugify).mock.calls).toEqual([['first'], ['second']])
  })
})
