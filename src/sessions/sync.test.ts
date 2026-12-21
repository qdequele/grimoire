import { expect, test, vi } from 'vitest'
import { reconcile } from './sync'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

test('reuses authorized sections only and forgets personal content after close', () => {
  const before = {
    sheet: { name: 'Alice' },
    cards: ['A'],
    markers: { cursor: 'first', versions: { sheet: 'abc', cards: 'xyz' } },
  }
  const next = {
    cursor: 'second',
    versions: { sheet: 'abc', cards: 'updated' },
    view: { cards: ['A', 'B'] },
    retain: ['sheet'],
  }
  expect(reconcile(before, next)).toMatchObject({ sheet: before.sheet, cards: ['A', 'B'] })
  expect(reconcile(undefined, next)).toBeUndefined()
  expect(reconcile(before, { ...next, versions: { sheet: 'other' } })).toBeUndefined()
  expect(reconcile(before, { cursor: 'first', same: true, view: { elapsed: 2 } })).toMatchObject({
    ...before,
    elapsed: 2,
  })
  expect(reconcile(before, { cursor: 'closed', view: { phase: 'ended' } })).toEqual({
    markers: { cursor: 'closed', versions: {} },
    phase: 'ended',
  })
})
