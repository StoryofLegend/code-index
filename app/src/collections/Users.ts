import type { CollectionConfig } from 'payload'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
  },
  auth: true,
  access: {
    create: () => true,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        const password = data?.password

        if (typeof password === 'string' && password.length < 8) {
          throw new Error('Password must be at least 8 characters long')
        }

        return data
      },
    ],
  },
  fields: [
    // Email added by default
    // Add more fields as needed
  ],
}
