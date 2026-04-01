import { z } from 'zod'

const userSchema = z.object({
  id: z.union([z.string(), z.number()]),
  email: z.email(),
})

const registerResponseSchema = z.object({
  success: z.literal(true),
})

const meResponseSchema = z.object({
  user: userSchema.nullable().optional(),
})

const registerPayloadSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
})

export type RegisterPayload = z.infer<typeof registerPayloadSchema>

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

  const registerJson = registerResponseSchema.safeParse(await registerResponse.json())
  if (!registerResponse.ok || !registerJson.success) {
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
