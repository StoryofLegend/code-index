import { describe, it, expect } from 'vitest'
import { stepStateFromStatus } from '@/components/repos/progress-stepper'

describe('stepStateFromStatus', () => {
  describe("status 'pending'", () => {
    it("step 'pending' è 'active'", () => {
      expect(stepStateFromStatus('pending', 'pending')).toBe('active')
    })

    it("step 'cloning' è 'waiting'", () => {
      expect(stepStateFromStatus('pending', 'cloning')).toBe('waiting')
    })

    it("step 'ready' è 'waiting'", () => {
      expect(stepStateFromStatus('pending', 'ready')).toBe('waiting')
    })
  })

  describe("status 'cloning'", () => {
    it("step 'pending' è 'done'", () => {
      expect(stepStateFromStatus('cloning', 'pending')).toBe('done')
    })

    it("step 'cloning' è 'active'", () => {
      expect(stepStateFromStatus('cloning', 'cloning')).toBe('active')
    })

    it("step 'summarizing' è 'waiting'", () => {
      expect(stepStateFromStatus('cloning', 'summarizing')).toBe('waiting')
    })
  })

  describe("status 'summarizing'", () => {
    it("step 'pending' è 'done'", () => {
      expect(stepStateFromStatus('summarizing', 'pending')).toBe('done')
    })

    it("step 'cloning' è 'done'", () => {
      expect(stepStateFromStatus('summarizing', 'cloning')).toBe('done')
    })

    it("step 'summarizing' è 'active'", () => {
      expect(stepStateFromStatus('summarizing', 'summarizing')).toBe('active')
    })

    it("step 'embedding' è 'waiting'", () => {
      expect(stepStateFromStatus('summarizing', 'embedding')).toBe('waiting')
    })
  })

  describe("status 'embedding'", () => {
    it("step 'pending' è 'done'", () => {
      expect(stepStateFromStatus('embedding', 'pending')).toBe('done')
    })

    it("step 'cloning' è 'done'", () => {
      expect(stepStateFromStatus('embedding', 'cloning')).toBe('done')
    })

    it("step 'summarizing' è 'done'", () => {
      expect(stepStateFromStatus('embedding', 'summarizing')).toBe('done')
    })

    it("step 'embedding' è 'active'", () => {
      expect(stepStateFromStatus('embedding', 'embedding')).toBe('active')
    })

    it("step 'ready' è 'waiting'", () => {
      expect(stepStateFromStatus('embedding', 'ready')).toBe('waiting')
    })
  })

  describe("status 'ready'", () => {
    it('tutti gli step sono done', () => {
      const steps = ['pending', 'cloning', 'summarizing', 'embedding', 'ready'] as const
      for (const step of steps) {
        expect(stepStateFromStatus('ready', step)).toBe('done')
      }
    })
  })

  describe("status 'error'", () => {
    it("step 'pending' è 'done' (era già avviato)", () => {
      expect(stepStateFromStatus('error', 'pending')).toBe('done')
    })

    it("step 'cloning' è 'waiting' (non completato)", () => {
      expect(stepStateFromStatus('error', 'cloning')).toBe('waiting')
    })

    it("step 'ready' è 'waiting'", () => {
      expect(stepStateFromStatus('error', 'ready')).toBe('waiting')
    })
  })
})
