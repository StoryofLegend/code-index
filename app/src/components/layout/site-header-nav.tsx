'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { isNavLinkActive } from '@/components/layout/nav-link-active'
import { cn } from '@/lib/utils'

type SiteHeaderNavProps = {
  isAuthenticated: boolean
}

type NavLinkProps = {
  href: string
  children: ReactNode
  pathname: string
}

function HeaderNavLink({ href, children, pathname }: NavLinkProps) {
  const isActive = isNavLinkActive(pathname, href)

  return (
    <Button
      variant={isActive ? 'secondary' : 'ghost'}
      asChild
      className={cn(isActive && 'font-medium')}
    >
      <Link href={href} aria-current={isActive ? 'page' : undefined}>
        {children}
      </Link>
    </Button>
  )
}

export function SiteHeaderNav({ isAuthenticated }: SiteHeaderNavProps) {
  const pathname = usePathname()

  return (
    <nav className="flex items-center gap-2" aria-label="Navigazione principale">
      <HeaderNavLink href="/" pathname={pathname}>
        Home
      </HeaderNavLink>
      {isAuthenticated ? (
        <>
          <HeaderNavLink href="/repos" pathname={pathname}>
            Repos
          </HeaderNavLink>
          <form action="/api/auth/logout" method="post">
            <Button type="submit">Logout</Button>
          </form>
        </>
      ) : (
        <Button asChild>
          <Link href="/login">Authenticate</Link>
        </Button>
      )}
    </nav>
  )
}
