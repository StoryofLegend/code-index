import type { CollectionConfig } from 'payload'

const ownSession: NonNullable<CollectionConfig['access']>['read'] = ({ req: { user } }) => {
  if (!user) return false
  return { user: { equals: user.id } }
}

export const ChatSessions: CollectionConfig = {
  slug: 'chat-sessions',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'repo', 'user', 'updatedAt'],
  },
  access: {
    read: ownSession,
    create: ({ req: { user } }) => Boolean(user),
    update: ownSession,
    delete: ownSession,
  },
  fields: [
    {
      name: 'repo',
      type: 'relationship',
      relationTo: 'repositories',
      required: true,
      index: true,
    },
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'title',
      type: 'text',
      admin: {
        description: 'Titolo della conversazione (opzionale; utile quando saranno supportate più chat per repo).',
      },
    },
    {
      name: 'messages',
      type: 'array',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'role',
          type: 'select',
          required: true,
          options: [
            { label: 'User', value: 'user' },
            { label: 'Assistant', value: 'assistant' },
          ],
        },
        {
          name: 'content',
          type: 'text',
          required: true,
        },
        {
          name: 'sources',
          type: 'array',
          admin: {
            description: 'Solo per messaggi assistant: citazioni al codice.',
            condition: (_, siblingData) => siblingData?.role === 'assistant',
          },
          fields: [
            { name: 'filePath', type: 'text', required: true },
            { name: 'startLine', type: 'number', required: true },
            { name: 'endLine', type: 'number', required: true },
          ],
        },
      ],
    },
  ],
}
