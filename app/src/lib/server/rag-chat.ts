export type RagChatMessage = {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export type RagChatSource = {
  filePath: string
  startLine?: number
  endLine?: number
}

export type RagChatResult = {
  answer: string
  sources: RagChatSource[]
}

export class RagChatError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status: number, message: string) {
    super(message)
    this.name = 'RagChatError'
    this.code = code
    this.status = status
  }
}

type RequestRagChatArgs = {
  ragServiceUrl: string
  repoId: number
  messages: RagChatMessage[]
  timeoutMs?: number
  fetchFn?: typeof fetch
}

type RagErrorBody = {
  error?: unknown
  message?: unknown
}

const DEFAULT_RAG_CHAT_TIMEOUT_MS = 60_000

export async function requestRagChat({
  ragServiceUrl,
  repoId,
  messages,
  timeoutMs = DEFAULT_RAG_CHAT_TIMEOUT_MS,
  fetchFn = fetch,
}: RequestRagChatArgs): Promise<RagChatResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetchFn(`${ragServiceUrl.replace(/\/$/, '')}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo_id: repoId, messages }),
      signal: controller.signal,
    })
  } catch (error) {
    if (isAbortError(error)) {
      throw new RagChatError('rag_service_timeout', 504, 'Il servizio RAG non ha risposto in tempo.')
    }
    throw new RagChatError('rag_service_error', 502, 'Il servizio RAG non è raggiungibile.')
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    const body = await readJsonErrorBody(response)
    const code = typeof body.error === 'string' ? body.error : defaultErrorCodeForStatus(response.status)
    const message =
      typeof body.message === 'string' && body.message.trim()
        ? body.message
        : 'La generazione della risposta non è riuscita.'
    throw new RagChatError(code, response.status, message)
  }

  const parsed = parseRagChatSse(await response.text())
  if (!parsed.answer.trim()) {
    throw new RagChatError('empty_rag_response', 502, 'Il servizio RAG ha restituito una risposta vuota.')
  }

  return parsed
}

export function parseRagChatSse(raw: string): RagChatResult {
  let answer = ''
  let sources: RagChatSource[] = []

  for (const event of parseSseEvents(raw)) {
    if (event.event === 'token') {
      const token = parseJsonValue(event.data)
      answer += typeof token === 'string' ? token : String(token ?? '')
    }

    if (event.event === 'sources') {
      const parsedSources = parseJsonValue(event.data)
      sources = Array.isArray(parsedSources) ? parsedSources.flatMap(normalizeSource) : []
    }
  }

  return { answer, sources }
}

export function appendSourcesSection(answer: string, sources: RagChatSource[]): string {
  if (sources.length === 0) return answer

  const lines = sources.map((source) => {
    const range =
      typeof source.startLine === 'number' && typeof source.endLine === 'number'
        ? ` righe ${source.startLine}-${source.endLine}`
        : typeof source.startLine === 'number'
          ? ` riga ${source.startLine}`
          : typeof source.endLine === 'number'
            ? ` fino a riga ${source.endLine}`
            : ''
    return `- \`${source.filePath}\`${range}`
  })

  return `${answer.trim()}\n\n**Fonti**\n${lines.join('\n')}`
}

function parseSseEvents(raw: string): Array<{ event: string; data: string }> {
  return raw
    .split(/\r?\n\r?\n/)
    .map((block) => {
      let event = 'message'
      const dataLines: string[] = []

      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          event = line.slice('event:'.length).trim()
        }
        if (line.startsWith('data:')) {
          dataLines.push(line.slice('data:'.length).trimStart())
        }
      }

      return { event, data: dataLines.join('\n') }
    })
    .filter((event) => event.data.length > 0)
}

function normalizeSource(value: unknown): RagChatSource[] {
  if (!value || typeof value !== 'object') return []
  const source = value as { filePath?: unknown; startLine?: unknown; endLine?: unknown }
  if (typeof source.filePath !== 'string' || source.filePath.trim().length === 0) return []

  return [
    {
      filePath: source.filePath.trim(),
      ...(typeof source.startLine === 'number' ? { startLine: source.startLine } : {}),
      ...(typeof source.endLine === 'number' ? { endLine: source.endLine } : {}),
    },
  ]
}

function parseJsonValue(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

async function readJsonErrorBody(response: Response): Promise<RagErrorBody> {
  try {
    const body = (await response.json()) as RagErrorBody
    return body && typeof body === 'object' ? body : {}
  } catch {
    return {}
  }
}

function defaultErrorCodeForStatus(status: number): string {
  if (status === 504) return 'rag_service_timeout'
  if (status === 404) return 'no_relevant_context'
  if (status >= 500) return 'rag_service_error'
  return 'rag_request_error'
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
