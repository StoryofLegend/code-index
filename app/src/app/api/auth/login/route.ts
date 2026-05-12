import { NextResponse } from 'next/server'

type LoginPayload = {
  email: string
  password: string
}

function getOrigin(request: Request): string {
  const url = new URL(request.url)
  return `${url.protocol}//${url.host}`
}

function asLoginPayload(body: unknown): LoginPayload | null {
  if (!body || typeof body !== 'object') return null

  const candidate = body as Partial<LoginPayload>
  if (typeof candidate.email !== 'string' || typeof candidate.password !== 'string') return null

  return {
    email: candidate.email,
    password: candidate.password,
  }
}

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? ''
  const isJsonRequest = contentType.includes('application/json')
  const body = isJsonRequest ? await request.json() : await request.formData()
  const payload = isJsonRequest
    ? asLoginPayload(body)
    : asLoginPayload({
        email: (body as FormData).get('email'),
        password: (body as FormData).get('password'),
      })

  if (!payload) {
    if (isJsonRequest) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
    return NextResponse.redirect(new URL('/login?error=invalid_input', request.url), 303)
  }

  const origin = getOrigin(request)
  const loginResponse = await fetch(`${origin}/api/users/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!loginResponse.ok) {
    if (isJsonRequest) {
      return NextResponse.json({ error: 'invalid_credentials' }, { status: 401 })
    }
    return NextResponse.redirect(new URL('/login?error=invalid_credentials', request.url), 303)
  }

  const response = isJsonRequest
    ? NextResponse.json({ success: true })
    : NextResponse.redirect(new URL('/', request.url), 303)
  const setCookie = loginResponse.headers.get('set-cookie')

  if (setCookie) {
    response.headers.set('set-cookie', setCookie)
  }

  return response
}
