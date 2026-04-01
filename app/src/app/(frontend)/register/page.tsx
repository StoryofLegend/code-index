import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function RegisterPage() {
  return (
    <section className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>Create your account</CardTitle>
          <CardDescription>Sign up with your email and password to start using code-index.</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/api/auth/register" className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                minLength={8}
                autoComplete="new-password"
                required
              />
              <p className="text-xs text-slate-600">Minimum 8 characters.</p>
            </div>

            <Button type="submit" className="w-full">
              Registrati
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
