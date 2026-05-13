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

describe('Auth registration', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })
  })

  it('creates a user with valid credentials', async () => {
    const email = uniqueEmail('register-valid')

    try {
      const user = await payload.create({
        collection: 'users',
        data: {
          email,
          password: 'Password1',
        },
      })

      expect(user.email).toBe(email)
    } finally {
      await deleteUserByEmail(email)
    }
  })

  it('rejects password shorter than 8 characters', async () => {
    const email = uniqueEmail('register-short')

    await expect(
      payload.create({
        collection: 'users',
        data: {
          email,
          password: 'short7',
        },
      }),
    ).rejects.toThrow()
  })

  it('rejects duplicate email registration', async () => {
    const email = uniqueEmail('register-duplicate')

    try {
      await payload.create({
        collection: 'users',
        data: {
          email,
          password: 'Password1',
        },
      })

      await expect(
        payload.create({
          collection: 'users',
          data: {
            email,
            password: 'Password1',
          },
        }),
      ).rejects.toThrow()
    } finally {
      await deleteUserByEmail(email)
    }
  })
})
