import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getIndexLeaseMs,
  getIndexMaxDurationMs,
  isIndexingInProgress,
  isRunStale,
  newRunState,
} from '@/lib/server/indexingRun'

const ORIGINAL_ENV = process.env

describe('indexing run utilities', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-23T10:00:00.000Z'))
    process.env = { ...ORIGINAL_ENV }
  })

  afterEach(() => {
    vi.useRealTimers()
    process.env = ORIGINAL_ENV
  })

  it('legge lease e durata massima da env solo se numeriche', () => {
    process.env.INDEX_LEASE_MS = '5000'
    process.env.INDEX_MAX_DURATION_MS = '12000'

    expect(getIndexLeaseMs()).toBe(5000)
    expect(getIndexMaxDurationMs()).toBe(12000)

    process.env.INDEX_LEASE_MS = 'not-a-number'
    process.env.INDEX_MAX_DURATION_MS = ''

    expect(getIndexLeaseMs()).toBe(2 * 60 * 1000)
    expect(getIndexMaxDurationMs()).toBe(30 * 60 * 1000)
  })

  it('riconosce solo gli stati di indicizzazione attivi', () => {
    expect(isIndexingInProgress('pending')).toBe(true)
    expect(isIndexingInProgress('embedding')).toBe(true)
    expect(isIndexingInProgress('ready')).toBe(false)
    expect(isIndexingInProgress('error')).toBe(false)
  })

  it('non considera stale una run fuori dagli stati attivi', () => {
    expect(isRunStale({ status: 'ready' }, new Date())).toBe(false)
  })

  it('considera stale run attive con metadata mancanti o date invalide', () => {
    const now = new Date('2026-05-23T10:00:00.000Z')

    expect(isRunStale({ status: 'cloning' }, now)).toBe(true)
    expect(
      isRunStale(
        {
          status: 'cloning',
          indexRunId: 'run-1',
          indexStartedAt: 'not-a-date',
          indexLeaseUntil: '2026-05-23T10:01:00.000Z',
        },
        now,
      ),
    ).toBe(true)
    expect(
      isRunStale(
        {
          status: 'cloning',
          indexRunId: 'run-1',
          indexStartedAt: '2026-05-23T09:59:00.000Z',
          indexLeaseUntil: 'not-a-date',
        },
        now,
      ),
    ).toBe(true)
  })

  it('considera stale run scadute per durata massima o lease', () => {
    process.env.INDEX_MAX_DURATION_MS = '1000'
    const now = new Date('2026-05-23T10:00:00.000Z')

    expect(
      isRunStale(
        {
          status: 'summarizing',
          indexRunId: 'run-1',
          indexStartedAt: '2026-05-23T09:59:58.000Z',
          indexLeaseUntil: '2026-05-23T10:01:00.000Z',
        },
        now,
      ),
    ).toBe(true)

    process.env.INDEX_MAX_DURATION_MS = '100000'

    expect(
      isRunStale(
        {
          status: 'summarizing',
          indexRunId: 'run-1',
          indexStartedAt: '2026-05-23T09:59:58.000Z',
          indexLeaseUntil: '2026-05-23T09:59:59.000Z',
        },
        now,
      ),
    ).toBe(true)
  })

  it('mantiene attiva una run valida non scaduta', () => {
    const now = new Date('2026-05-23T10:00:00.000Z')

    expect(
      isRunStale(
        {
          status: 'embedding',
          indexRunId: 'run-1',
          indexStartedAt: '2026-05-23T09:59:00.000Z',
          indexLeaseUntil: '2026-05-23T10:01:00.000Z',
        },
        now,
      ),
    ).toBe(false)
  })

  it('crea metadata coerenti per una nuova run', () => {
    process.env.INDEX_LEASE_MS = '60000'

    const state = newRunState(3)

    expect(state.indexRunId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    expect(state.indexStartedAt).toBe('2026-05-23T10:00:00.000Z')
    expect(state.lastIndexHeartbeatAt).toBe('2026-05-23T10:00:00.000Z')
    expect(state.indexLeaseUntil).toBe('2026-05-23T10:01:00.000Z')
    expect(state.indexAttempts).toBe(3)
  })
})
