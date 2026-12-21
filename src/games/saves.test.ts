import { expect, it, vi } from 'vitest'
import { chooseGameCopy, gameWriter } from './saves'

const state = { scene: 'platform', party: [], done: [], playRevision: 4 }
const local = { scen: { train: { scene: 'opening' } }, savedAt: 999, playRevision: 3 }

it('uses only pending browser copies based on the same play revision', () => {
  expect(chooseGameCopy(state, local)).toBeUndefined()
  const legacy = { ...local, savedAt: 10 }
  expect(chooseGameCopy({ ...state, legacy }, local)).toBe(legacy)
  expect(chooseGameCopy({ ...state, legacy }, { ...local, playRevision: 4 })).toMatchObject({ savedAt: 999 })
  expect(
    chooseGameCopy({ ...state, playRevision: undefined }, { ...local, playRevision: undefined }),
  ).toMatchObject({ savedAt: 999 })
})

it('serializes saves, coalesces rapid changes, and retries a lost reply using the same operation', async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(5)
    .mockResolvedValueOnce(6)
  const confirmed = vi.fn(),
    failed = vi.fn()
  const writer = gameWriter({ revision: 4, save, confirmed, failed })
  for (const scene of ['one', 'two', 'three']) writer.enqueue({ state: { ...state, scene }, removed: [] })
  await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce())
  failed.mock.calls[0][1]()
  await vi.waitFor(() => expect(writer.revision()).toBe(6))
  expect(save).toHaveBeenCalledTimes(3)
  expect(save.mock.calls[0]).toEqual(save.mock.calls[1])
  expect(save.mock.calls[2][1]).toBe(5)
  expect(save.mock.calls[2][0].state.scene).toBe('three')
  expect(confirmed.mock.calls).toEqual([[5], [6]])
})

it('never rebases an unreviewed scene after an account conflict', async () => {
  const save = vi.fn().mockRejectedValue(new Error('game_changed'))
  const failed = vi.fn()
  const writer = gameWriter({ revision: 4, save, failed, confirmed: vi.fn() })
  writer.enqueue({ state, removed: [] })
  await vi.waitFor(() => expect(failed).toHaveBeenCalledWith(state.scene, undefined))
  writer.enqueue({ state, removed: [] })
  writer.retry()
  expect(save).toHaveBeenCalledOnce()
  expect(writer.conflicted()).toBe(true)
  expect(writer.revision()).toBe(4)
})
