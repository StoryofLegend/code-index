import { NextResponse } from 'next/server'

type RegisterPayload = {
  email: string
  password: string
}

function getOrigin(request: Request): string {
  const url = new URL(request.url)
  return `${url.protocol}//${url.host}`
}

function asRegisterPayload(body: unknown): RegisterPayload | null {
  if (!body || typeof body !== 'object') return null

  const candidate = body as Partial<RegisterPayload>
  if (typeof candidate.email !== 'string' || typeof candidate.password !== 'string') return null

  return {
    email: candidate.email,
    password: candidate.password,
  }
}

export async function POST(request: Request): Promise<Response> {
  const formData = await request.formData()
  const payload = asRegisterPayload({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!payload) {
    return NextResponse.redirect(new URL('/register?error=invalid_input', request.url), 303)
  }

  const origin = getOrigin(request)

  const createResponse = await fetch(`${origin}/api/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!createResponse.ok) {
    return NextResponse.redirect(new URL('/register?error=registration_failed', request.url), 303)
  }

  const loginResponse = await fetch(`${origin}/api/users/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!loginResponse.ok) {
    return NextResponse.redirect(new URL('/register?error=login_failed', request.url), 303)
  }

  const response = NextResponse.redirect(new URL('/', request.url), 303)
  const setCookie = loginResponse.headers.get('set-cookie')

  if (setCookie) {
    response.headers.set('set-cookie', setCookie)
  }

  return response
}
