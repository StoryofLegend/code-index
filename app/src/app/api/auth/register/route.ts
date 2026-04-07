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

function isDuplicateEmailError(responseBody: unknown): boolean {
  if (!responseBody || typeof responseBody !== 'object') return false

  const candidate = responseBody as {
    errors?: Array<{ data?: { errors?: Array<{ message?: string; path?: string }> } }>
  }

  return Boolean(
    candidate.errors?.some((issue) =>
      issue.data?.errors?.some(
        (fieldError) =>
          fieldError.path === 'email' &&
          typeof fieldError.message === 'string' &&
          fieldError.message.toLowerCase().includes('already registered'),
      ),
    ),
  )
}

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? ''
  const isJsonRequest = contentType.includes('application/json')
  const body = isJsonRequest ? await request.json() : await request.formData()
  const payload = isJsonRequest
    ? asRegisterPayload(body)
    : asRegisterPayload({
        email: (body as FormData).get('email'),
        password: (body as FormData).get('password'),
      })

  if (!payload) {
    if (isJsonRequest) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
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
    const createErrorBody = await createResponse.json().catch(() => null)
    const duplicateEmail = isDuplicateEmailError(createErrorBody)

    if (isJsonRequest) {
      return NextResponse.json({ error: duplicateEmail ? 'email_already_used' : 'registration_failed' }, { status: 400 })
    }
    return NextResponse.redirect(
      new URL(`/register?error=${duplicateEmail ? 'email_already_used' : 'registration_failed'}`, request.url),
      303,
    )
  }

  const loginResponse = await fetch(`${origin}/api/users/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!loginResponse.ok) {
    if (isJsonRequest) {
      return NextResponse.json({ error: 'login_failed' }, { status: 401 })
    }
    return NextResponse.redirect(new URL('/register?error=login_failed', request.url), 303)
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
