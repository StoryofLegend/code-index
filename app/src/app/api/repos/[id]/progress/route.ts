import { getPayload } from 'payload'
import config from '@payload-config'

const POLL_INTERVAL_MS = 2000
const TERMINAL_STATUSES = new Set(['ready', 'error'])

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const payload = await getPayload({ config })

      const send = (data: Record<string, unknown>) => {
        const chunk = `event: status\ndata: ${JSON.stringify(data)}\n\n`
        controller.enqueue(encoder.encode(chunk))
      }

      let lastStatus: string | null = null
      let lastProgress: number | null = null
      let active = true

      request.signal.addEventListener('abort', () => {
        active = false
      })

      while (active) {
        try {
          const repo = await payload.findByID({
            collection: 'repositories',
            id,
            depth: 0,
            overrideAccess: true,
          })

          const currentStatus = repo.status ?? 'pending'
          const currentProgress = repo.progress ?? 0

          const currentSummary = repo.summary ?? null
          const currentErrorMessage = repo.errorMessage ?? null

          const statusChanged = currentStatus !== lastStatus
          const progressChanged = currentProgress !== lastProgress

          if (statusChanged || progressChanged) {
            const eventData: Record<string, unknown> = {
              status: currentStatus,
              progress: currentProgress,
            }
            if (repo.commitId) {
              eventData.commitId = repo.commitId
            }
            if (currentSummary) {
              eventData.summary = currentSummary
            }
            if (currentErrorMessage) {
              eventData.errorMessage = currentErrorMessage
            }
            send(eventData)
            lastStatus = currentStatus
            lastProgress = currentProgress
          }

          if (TERMINAL_STATUSES.has(currentStatus)) {
            controller.close()
            return
          }
        } catch (err) {
          console.error('[SSE] polling error:', err)
          controller.close()
          return
        }

        await new Promise<void>((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      }

      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
