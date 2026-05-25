import { NextResponse } from 'next/server'

function getOrigin(request: Request): string {
  const url = new URL(request.url)
  return `${url.protocol}//${url.host}`
}

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? ''
  const isJsonRequest = contentType.includes('application/json')
  const origin = getOrigin(request)

  const logoutResponse = await fetch(`${origin}/api/users/logout`, {
    method: 'POST',
    headers: {
      cookie: request.headers.get('cookie') ?? '',
    },
  })

  if (!logoutResponse.ok) {
    if (isJsonRequest) {
      return NextResponse.json({ error: 'logout_failed' }, { status: 400 })
    }
    return NextResponse.redirect(new URL('/?error=logout_failed', request.url), 303)
  }

  const response = isJsonRequest
    ? NextResponse.json({ success: true })
    : NextResponse.redirect(new URL('/', request.url), 303)
  const setCookie = logoutResponse.headers.get('set-cookie')

  if (setCookie) {
    response.headers.set('set-cookie', setCookie)
  }

  return response
}
