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
  staticAnalysis: z.object({
    target: z.enum(['repo', 'file']),
    filePath: z.string().optional(),
  }).optional(),
})

export type ChatPostBody = z.infer<typeof chatPostBodySchema>

export function lastNonEmptyUserMessage(messages: ChatPostBody['messages']): { content: string } | null {
  const last = messages.filter((m) => m.role === 'user').at(-1)
  if (!last) return null

  const content = last.content.trim()
  return content.length > 0 ? { content } : null
}
export function validateStaticAnalysisRequest(
  req: ChatPostBody['staticAnalysis']
): { valid: true } | { valid: false; error: string } {
  if (!req) return { valid: true }
  if (req.target === 'file' && (!req.filePath || req.filePath.trim() === '')) {
    return { valid: false, error: 'filePath_required_for_file_target' }
  }
  return { valid: true }
}
