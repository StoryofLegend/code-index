import Link from 'next/link'
import { Button } from '@/components/ui/button'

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

        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/">Home</Link>
          </Button>
          {isAuthenticated ? (
            <>
              <Button variant="ghost" asChild>
                <Link href="/repos">Repository</Link>
              </Button>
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
      </div>
    </header>
  )
}
