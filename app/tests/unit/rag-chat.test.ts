import { describe, it, expect, vi } from 'vitest'

import {
  appendSourcesSection,
  parseRagChatSse,
  requestRagChat,
} from '@/lib/server/rag-chat'

describe('parseRagChatSse', () => {
  it('accumula token e fonti dallo stream SSE del RAG', () => {
    const parsed = parseRagChatSse(
      [
        'event: token',
        'data: "Ciao "',
        '',
        'event: token',
        'data: "mondo"',
        '',
        'event: sources',
        'data: [{"filePath":"src/a.ts","startLine":1,"endLine":3}]',
        '',
      ].join('\n'),
    )

    expect(parsed.answer).toBe('Ciao mondo')
    expect(parsed.sources).toEqual([{ filePath: 'src/a.ts', startLine: 1, endLine: 3 }])
  })
})

describe('appendSourcesSection', () => {
  it('aggiunge una sezione fonti leggibile senza perdere i metadati strutturati', () => {
    expect(
      appendSourcesSection('Risposta', [{ filePath: 'src/a.ts', startLine: 1, endLine: 3 }]),
    ).toContain('`src/a.ts` righe 1-3')
  })
})

describe('requestRagChat', () => {
  it('chiama /chat e ritorna risposta parsata', async () => {
    const fetchFn = vi.fn(async () => {
      return new Response('event: token\ndata: "Risposta"\n\nevent: sources\ndata: []\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    }) as typeof fetch

    const result = await requestRagChat({
      ragServiceUrl: 'http://rag.local/',
      repoId: 7,
      messages: [{ role: 'user', content: 'Domanda?' }],
      fetchFn,
    })

    expect(result.answer).toBe('Risposta')
    expect(fetchFn).toHaveBeenCalledWith(
      'http://rag.local/chat',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          repo_id: 7,
          messages: [{ role: 'user', content: 'Domanda?' }],
        }),
      }),
    )
  })

  it('propaga errori strutturati del RAG', async () => {
    const fetchFn = vi.fn(async () => {
      return Response.json({ error: 'llm_timeout', message: 'timeout' }, { status: 504 })
    }) as typeof fetch

    await expect(
      requestRagChat({
        ragServiceUrl: 'http://rag.local',
        repoId: 7,
        messages: [{ role: 'user', content: 'Domanda?' }],
        fetchFn,
      }),
    ).rejects.toMatchObject({
      code: 'llm_timeout',
      status: 504,
      message: 'timeout',
    })
  })
})
