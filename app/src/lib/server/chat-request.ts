import { z } from 'zod'

export const chatPostBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
      }),
    )
    .min(1),
  sessionId: z.union([z.string(), z.number()]).optional(),
})

export type ChatPostBody = z.infer<typeof chatPostBodySchema>
