import { describe, it, expect, vi } from 'vitest'

import { appendSourcesSection, parseRagChatSse, requestRagChat } from '@/lib/server/rag-chat'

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

  it('normalizza token non JSON e scarta fonti incomplete', () => {
    const parsed = parseRagChatSse(
      [
        'event: token',
        'data: testo semplice',
        '',
        'event: token',
        'data: null',
        '',
        'event: sources',
        'data: [{"filePath":" src/b.ts ","startLine":4},{"filePath":""},{"endLine":7}]',
        '',
        'event: ignored',
        'data: true',
        '',
      ].join('\n'),
    )

    expect(parsed.answer).toBe('testo semplice')
    expect(parsed.sources).toEqual([{ filePath: 'src/b.ts', startLine: 4 }])
  })
})

describe('appendSourcesSection', () => {
  it('lascia invariata la risposta se non ci sono fonti', () => {
    expect(appendSourcesSection('Risposta', [])).toBe('Risposta')
  })

  it('aggiunge una sezione fonti leggibile senza perdere i metadati strutturati', () => {
    expect(
      appendSourcesSection('Risposta', [{ filePath: 'src/a.ts', startLine: 1, endLine: 3 }]),
    ).toContain('`src/a.ts` righe 1-3')
  })

  it('formatta fonti con una sola estremita di range', () => {
    const rendered = appendSourcesSection('Risposta', [
      { filePath: 'src/start.ts', startLine: 10 },
      { filePath: 'src/end.ts', endLine: 20 },
      { filePath: 'README.md' },
    ])

    expect(rendered).toContain('`src/start.ts` riga 10')
    expect(rendered).toContain('`src/end.ts` fino a riga 20')
    expect(rendered).toContain('`README.md`')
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

  it('usa codici di default quando il corpo errore non e JSON', async () => {
    const fetchFn = vi.fn(async () => {
      return new Response('Service unavailable', { status: 503 })
    }) as typeof fetch

    await expect(
      requestRagChat({
        ragServiceUrl: 'http://rag.local',
        repoId: 7,
        messages: [{ role: 'user', content: 'Domanda?' }],
        fetchFn,
      }),
    ).rejects.toMatchObject({
      code: 'rag_service_error',
      status: 503,
      message: 'La generazione della risposta non è riuscita.',
    })
  })

  it('mappa 404 a contesto non disponibile', async () => {
    const fetchFn = vi.fn(async () => {
      return Response.json({}, { status: 404 })
    }) as typeof fetch

    await expect(
      requestRagChat({
        ragServiceUrl: 'http://rag.local',
        repoId: 7,
        messages: [{ role: 'user', content: 'Domanda?' }],
        fetchFn,
      }),
    ).rejects.toMatchObject({
      code: 'no_relevant_context',
      status: 404,
    })
  })

  it('rifiuta risposte RAG vuote', async () => {
    const fetchFn = vi.fn(async () => {
      return new Response('event: token\ndata: "   "\n\n', { status: 200 })
    }) as typeof fetch

    await expect(
      requestRagChat({
        ragServiceUrl: 'http://rag.local',
        repoId: 7,
        messages: [{ role: 'user', content: 'Domanda?' }],
        fetchFn,
      }),
    ).rejects.toMatchObject({
      code: 'empty_rag_response',
      status: 502,
    })
  })

  it('mappa errori di rete del servizio RAG', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('network down')
    }) as typeof fetch

    await expect(
      requestRagChat({
        ragServiceUrl: 'http://rag.local',
        repoId: 7,
        messages: [{ role: 'user', content: 'Domanda?' }],
        fetchFn,
      }),
    ).rejects.toMatchObject({
      code: 'rag_service_error',
      status: 502,
    })
  })
})
