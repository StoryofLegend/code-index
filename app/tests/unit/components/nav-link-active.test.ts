import { describe, expect, it } from 'vitest'

import { isNavLinkActive } from '@/components/layout/nav-link-active'

describe('isNavLinkActive', () => {
  it('marks Home active only on root path', () => {
    expect(isNavLinkActive('/', '/')).toBe(true)
    expect(isNavLinkActive('/repos', '/')).toBe(false)
    expect(isNavLinkActive('/repos/42', '/')).toBe(false)
  })

  it('marks Repos active on list and detail routes', () => {
    expect(isNavLinkActive('/repos', '/repos')).toBe(true)
    expect(isNavLinkActive('/repos/42', '/repos')).toBe(true)
    expect(isNavLinkActive('/', '/repos')).toBe(false)
    expect(isNavLinkActive('/login', '/repos')).toBe(false)
  })

  it('matches exact paths for other hrefs', () => {
    expect(isNavLinkActive('/login', '/login')).toBe(true)
    expect(isNavLinkActive('/login/extra', '/login')).toBe(true)
    expect(isNavLinkActive('/', '/login')).toBe(false)
  })
})
