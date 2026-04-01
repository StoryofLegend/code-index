export default function RegisterPage() {
  return (
    <main>
      <h1>Registrazione</h1>
      <form method="post" action="/api/auth/register">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required />

        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" minLength={8} required />

        <button type="submit">Registrati</button>
      </form>
    </main>
  )
}
