import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as slugifyModule from '@/utils/slugify'

/**
 * TODO: REMOVE
 * This is just to explain the use of vitest mocking.
 * */

describe('slugify', () => {
  it('converts spaces to hyphens', () => {
    expect(slugifyModule.slugify('Hello World')).toBe('hello-world')
  })

  it('lowercases the result', () => {
    expect(slugifyModule.slugify('UPPER CASE')).toBe('upper-case')
  })

  it('strips leading and trailing whitespace', () => {
    expect(slugifyModule.slugify('  hello  ')).toBe('hello')
  })

  it('collapses multiple spaces into a single hyphen', () => {
    expect(slugifyModule.slugify('foo   bar')).toBe('foo-bar')
  })

  it('removes special characters', () => {
    expect(slugifyModule.slugify('hello! @world#')).toBe('hello-world')
  })
})

// Demonstrates vi.spyOn — the Vitest equivalent of Mockito's spy()
describe('slugify with vi.spyOn', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('can be spied on to verify call count and arguments', () => {
    const spy = vi.spyOn(slugifyModule, 'slugify')

    slugifyModule.slugify('test input')

    expect(spy).toHaveBeenCalledOnce()
    expect(spy).toHaveBeenCalledWith('test input')
  })
})
