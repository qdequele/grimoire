import { describe, expect, it } from 'vitest'
import { loopOffset } from './audio'
import { boardSpace, nextPin, offset, previewMap, remaining } from './stage'
import { leads } from './leads'
import { emptyGraph } from '@/writing/graph'
import { enoughSpace, localEvents } from '@/field/compare'

describe('table projections', () => {
  it('finds a free position through all 64 board cards and reuses a space after moderation', () => {
    const pins: { x: number; y: number }[] = []
    for (let i = 0; i < 64; i++) {
      const pin = nextPin(pins)
      expect(pins).not.toContainEqual(pin)
      if (i < 16) expect(boardSpace([...pins, pin]).width).toBe(720)
      pins.push(pin)
    }
    const [hidden] = pins.splice(4, 1)
    expect(nextPin(pins)).toEqual(hidden)
    expect(boardSpace(pins).width).toBeGreaterThan(720)
  })
  it('uses the same room crop as the server and ignores unselected rows', () => {
    const source = { ground: ['...s..', '###dw.', '......'], secret: ['  x   ', '      ', 'xxxxxx'] }
    expect(previewMap(source, { x: 1, y: 0, w: 4, h: 2 })).toEqual(['. #.', '##dw'])
    expect(previewMap(source, { x: 1, y: 0, w: 40, h: 2 })).toEqual([])
    expect(previewMap(source, { x: 0, y: 2, w: 6, h: 1 })).toEqual(['      '])
  })
  it('synchronizes loop phases after joining late, and freezes countdowns at zero', () => {
    const time = new Date(20_000).toISOString()
    expect(offset(18_000, 19_000, time)).toBe(1500)
    expect(loopOffset(time, 33_500, 6)).toBe(1.5)
    expect(loopOffset(time, 18_000, 6)).toBe(0)
    expect(remaining(null, 0)).toBe('')
    expect(remaining(120, 12)).toBe('01:48')
    expect(remaining(120, 160)).toBe('00:00')
  })
  it('unlocks available conclusions after real clues, excluding decoys', () => {
    const graph = emptyGraph()
    const base = { text: 'ticket', scene: 'start', requires: [], conclusion: 'train' }
    graph.clues = [
      { ...base, id: 'a' },
      { ...base, id: 'b', decoy: true },
      { ...base, id: 'c', conclusion: 'end', requires: ['train'] },
    ]
    expect(leads(graph, { b: 'shared' }).map((x) => x.status)).toEqual(['available', 'shared', 'hidden'])
    expect(leads(graph, { a: 'found' }).map((x) => x.status)).toEqual(['found', 'available', 'available'])
  })
  it('reserves room for a second copy and preserves unacknowledged operation order', () => {
    expect(enoughSpace({ quota: 1_500_000, usage: 10_000 }, 300_000)).toBe(false)
    expect(enoughSpace({ quota: 2_500_000, usage: 10_000 }, 300_000)).toBe(true)
    const log = ['a', 'b', 'c'].map((id) => ({ id, at: 'now', body: 'text', kind: 'note' as const }))
    expect(localEvents(log, [log[1]])).toEqual([log[0], log[2]])
  })
})
