import { z } from 'zod'

const userSchema = z.object({
  id: z.union([z.string(), z.number()]),
  email: z.email(),
})

const registerResponseSchema = z.object({
  success: z.literal(true),
})

const registerErrorResponseSchema = z.object({
  error: z.string(),
})

const loginResponseSchema = z.object({
  success: z.literal(true),
})

const meResponseSchema = z.object({
  user: userSchema.nullable().optional(),
})

const registerPayloadSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
})

const loginPayloadSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
})

export type RegisterPayload = z.infer<typeof registerPayloadSchema>
export type LoginPayload = z.infer<typeof loginPayloadSchema>

export async function registerUser(payload: RegisterPayload): Promise<void> {
  const parsedPayload = registerPayloadSchema.parse(payload)

  const registerResponse = await fetch('/api/auth/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(parsedPayload),
    credentials: 'include',
  })

  const registerBody: unknown = await registerResponse.json().catch(() => null)
  const registerJson = registerResponseSchema.safeParse(registerBody)
  if (!registerResponse.ok || !registerJson.success) {
    const registerErrorJson = registerErrorResponseSchema.safeParse(registerBody)

    if (registerErrorJson.success && registerErrorJson.data.error === 'email_already_used') {
      throw new Error('This email has already been used.')
    }

    throw new Error('Unable to register user.')
  }

  const meResponse = await fetch('/api/users/me', {
    method: 'GET',
    credentials: 'include',
  })

  const meJson = meResponseSchema.safeParse(await meResponse.json())
  if (!meResponse.ok || !meJson.success || !meJson.data.user) {
    throw new Error('Authentication verification failed.')
  }
}

export async function loginUser(payload: LoginPayload): Promise<void> {
  const parsedPayload = loginPayloadSchema.parse(payload)

  const loginResponse = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(parsedPayload),
    credentials: 'include',
  })

  const loginJson = loginResponseSchema.safeParse(await loginResponse.json())
  if (!loginResponse.ok || !loginJson.success) {
    throw new Error('Invalid email or password.')
  }

  const meResponse = await fetch('/api/users/me', {
    method: 'GET',
    credentials: 'include',
  })

  const meJson = meResponseSchema.safeParse(await meResponse.json())
  if (!meResponse.ok || !meJson.success || !meJson.data.user) {
    throw new Error('Authentication verification failed.')
  }
}
