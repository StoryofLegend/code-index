import { describe, it, expect, beforeAll } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'

let payload: Payload

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`
}

async function deleteUserByEmail(email: string): Promise<void> {
  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: email,
      },
    },
  })
}

describe('Auth login', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })
  })

  it('authenticates with valid credentials', async () => {
    const email = uniqueEmail('login-valid')
    const password = 'Password1'

    try {
      await payload.create({
        collection: 'users',
        data: {
          email,
          password,
        },
      })

      const result = await payload.login({
        collection: 'users',
        data: {
          email,
          password,
        },
      })

      expect(result.user?.email).toBe(email)
      expect(result.token).toBeTypeOf('string')
      expect(result.exp).toBeTypeOf('number')
    } finally {
      await deleteUserByEmail(email)
    }
  })

  it('rejects invalid credentials', async () => {
    const email = uniqueEmail('login-invalid')
    const password = 'Password1'

    try {
      await payload.create({
        collection: 'users',
        data: {
          email,
          password,
        },
      })

      await expect(
        payload.login({
          collection: 'users',
          data: {
            email,
            password: 'WrongPassword1',
          },
        }),
      ).rejects.toThrow()
    } finally {
      await deleteUserByEmail(email)
    }
  })
})
