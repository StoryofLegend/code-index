import { headers } from 'next/headers'

type MeResponse = {
  user?: {
    id?: string | number
    email?: string
  } | null
}

export type AuthSession = {
  isAuthenticated: boolean
  email: string | null
  userId: string | null
}

function getOriginFromHeaders(requestHeaders: Headers): string | null {
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host')
  if (!host) return null

  const protocol = requestHeaders.get('x-forwarded-proto') ?? 'http'
  return `${protocol}://${host}`
}

export async function getAuthSession(): Promise<AuthSession> {
  const requestHeaders = await headers()
  const cookieHeader = requestHeaders.get('cookie')
  const origin = getOriginFromHeaders(requestHeaders)

  if (!cookieHeader || !origin) {
    return { isAuthenticated: false, email: null, userId: null }
  }

  const meResponse = await fetch(`${origin}/api/users/me`, {
    method: 'GET',
    headers: {
      cookie: cookieHeader,
    },
    cache: 'no-store',
  })

  if (!meResponse.ok) {
    return { isAuthenticated: false, email: null, userId: null }
  }

  const mePayload = (await meResponse.json()) as MeResponse
  if (!mePayload.user) {
    return { isAuthenticated: false, email: null, userId: null }
  }

  return {
    isAuthenticated: true,
    email: typeof mePayload.user.email === 'string' ? mePayload.user.email : null,
    userId: mePayload.user.id != null ? String(mePayload.user.id) : null,
  }
}
