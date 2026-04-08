import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import GitUrlForm from '@/components/ui/gitUrlForm'
import { getAuthSession } from '@/lib/server/auth-session'

export default async function HomePage() {
  const session = await getAuthSession()

  if (session.isAuthenticated) {
    return (
      <section className="mx-auto max-w-3xl space-y-8">
        <div className="space-y-4 text-center">
          <p className="text-sm font-medium uppercase tracking-wider text-slate-600">
            Code Search Platform
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            code-index
          </h1>
          <p className="text-lg text-slate-600">You&apos;re already logged in.</p>
          {session.email ? (
            <p className="text-sm text-slate-500">Signed in as {session.email}</p>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Welcome back</CardTitle>
            <CardDescription>
              Your session is active. More personalized features are coming soon.
            </CardDescription>
          </CardHeader>
        </Card>

        <GitUrlForm />
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-4 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-slate-600">
          Code Search Platform
        </p>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">code-index</h1>
        <p className="text-lg text-slate-600">
          Create your account to get a personal and persistent experience while exploring your
          project knowledge base.
        </p>
      </div>

      <div className="flex justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/register">Get Started</Link>
        </Button>
        <Button asChild variant="secondary" size="lg">
          <Link href="/login">Login</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Personal workspace</CardTitle>
          <CardDescription>
            Your account unlocks personalized sessions and saved usage across visits.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-slate-600">
            Sign up with a valid email and a compliant password to be automatically authenticated
            and redirected to the home page.
          </p>
        </CardContent>
      </Card>

      <GitUrlForm />
    </section>
  )
}
