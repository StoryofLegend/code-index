import Link from 'next/link'
import { SiteHeaderNav } from '@/components/layout/site-header-nav'

type SiteHeaderProps = {
  isAuthenticated: boolean
}

export function SiteHeader({ isAuthenticated }: SiteHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="container flex h-16 items-center justify-between">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          code-index
        </Link>

        <SiteHeaderNav isAuthenticated={isAuthenticated} />
      </div>
    </header>
  )
}
