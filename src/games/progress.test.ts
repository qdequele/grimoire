import { expect, it, vi } from 'vitest'
import { progressKey, progressWriter } from './progress'

it('retries failed progress and serializes the newest snapshot after it', async () => {
  vi.useFakeTimers()
  try {
    const confirmed = new Map([['a', 'old']])
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const save = progressWriter(confirmed, send, vi.fn())
    save('a', '1')
    await vi.advanceTimersByTimeAsync(0)
    expect(confirmed.get('a')).toBe('old')
    save('a', '2')
    save('a', '3')
    await vi.advanceTimersByTimeAsync(1000)
    expect(send.mock.calls).toEqual([['a', '1'], ['a', '3']])
    expect(confirmed.get('a')).toBe('3')
    expect(progressKey({ b: 2, a: 1 })).toEqual(progressKey({ a: 1, b: 2 }))
  } finally { vi.useRealTimers() }
})
