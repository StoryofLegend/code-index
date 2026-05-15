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

export function lastNonEmptyUserMessage(messages: ChatPostBody['messages']): { content: string } | null {
  const last = messages.filter((m) => m.role === 'user').at(-1)
  if (!last) return null

  const content = last.content.trim()
  return content.length > 0 ? { content } : null
}
