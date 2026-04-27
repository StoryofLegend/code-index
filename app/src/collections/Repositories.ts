import type { CollectionConfig } from 'payload'

export const Repositories: CollectionConfig = {
  slug: 'repositories',
  admin: {
    useAsTitle: 'name',
  },
  access: {
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  fields: [
    {
      name: 'githubUrl',
      type: 'text',
      required: true,
    },
    {
      name: 'owner',
      type: 'text',
      required: true,
    },
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'commitId',
      type: 'text',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Cloning', value: 'cloning' },
        { label: 'Summarizing', value: 'summarizing' },
        { label: 'Embedding', value: 'embedding' },
        { label: 'Ready', value: 'ready' },
        { label: 'Error', value: 'error' },
      ],
    },
    {
      name: 'progress',
      type: 'number',
      defaultValue: 0,
    },
    {
      name: 'summary',
      type: 'json',
    },
    {
      name: 'errorMessage',
      type: 'text',
    },
    {
      name: 'indexRunId',
      type: 'text',
      admin: { description: 'Id della run di indicizzazione attiva (correlazione con RAG / webhook)' },
    },
    {
      name: 'indexStartedAt',
      type: 'date',
    },
    {
      name: 'indexLeaseUntil',
      type: 'date',
    },
    {
      name: 'lastIndexHeartbeatAt',
      type: 'date',
    },
    {
      name: 'indexAttempts',
      type: 'number',
      defaultValue: 0,
    },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'users',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
    },
  ],
}
