import { describe, expect, it } from 'vitest'
import { makeT } from '@/i18n/t'
import { lastTrain } from './lastTrain'
import { links } from './links'
import { editableStory, readPack, unzipPack, zipPack } from '@/stories/pack'
import { playerViewSchema, emptyGraph, inspect, layers, move, openingScenes, reachable, type Book } from './graph'

const packs = import.meta.glob<Book>('/stories/*/story.json', { eager: true, import: 'default' })
const t = makeT('en')
function scene(): Book {
  return {
    format: 'grimoire-story/1',
    meta: { id: 'train', title: 'Train', lang: 'en' },
    acts: [{ id: 'one', title: 'I', scenes: [{ id: 'hall', title: 'Station' }] }],
    investigation: {
      ...emptyGraph(),
      conclusions: [
        { id: 'platform', title: 'Gate' },
        { id: 'train', title: 'Destination', ending: true },
      ],
      clues: [
        { id: 'ticket', text: '7', scene: 'hall', conclusion: 'platform', requires: [], gated: true },
        { id: 'timetable', text: 'End of line', scene: 'hall', conclusion: 'train', requires: ['platform'] },
      ],
    },
  }
}
describe('manuscript graph', () => {
  it('round-trips the original packs, including fields outside the forms', () => {
    expect(Object.keys(packs).length).toBeGreaterThanOrEqual(8)
    for (const story of Object.values(packs)) {
      expect(editableStory(story)).toBe(true)
      expect(readPack(unzipPack(zipPack(story, []))).story).toEqual(story)
    }
  })
  it('identifies the exact check blocking an ending and clears it after a backup', () => {
    const book = scene()
    expect(inspect(book, [], t).find((i) => i.target === 'ticket')?.text).toContain('Destination')
    book.investigation!.clues[0].backup = 'Ask the guard'
    expect(inspect(book, [], t).filter((i) => i.area === 'routes')).toEqual([])
    expect(readPack(unzipPack(zipPack(book, []))).warnings).toEqual([])
  })
  it('handles entryless cycles, alternatives and red herrings', () => {
    const graph = scene().investigation!
    graph.clues[0].requires = ['train']
    graph.clues.push({ ...graph.clues[0], id: 'decoy', requires: [], decoy: true })
    expect(reachable(graph, new Set(['hall'])).size).toBe(0)
    graph.clues[2].decoy = false
    expect(reachable(graph, new Set(['hall'])).size).toBe(2)
    expect(reachable(graph, new Set()).size).toBe(0)
    expect(move(graph.clues, 1, -1)[0].id).toBe('timetable')
  })
  it('blocks malformed references and missing files', () => {
    const book = scene()
    book.handouts = [{ id: 'doc', title: 'A', scene: 'closed', image: 'images/a.png' }]
    expect(inspect(book, [], t).filter((i) => i.blocking)).toHaveLength(2)
  })
})

describe('the working copy', () => {
  it('distinguishes malformed imports from extension fields', () => {
    expect(editableStory({ ...scene(), acts: [{ id: 'one', title: 'One', scenes: 'closed' }] })).toBe(false)
    expect(editableStory({ ...scene(), npcs: {} })).toBe(false)
    expect(editableStory({ ...scene(), future: { x: 'untouched' } })).toBe(true)
    expect(readPack([{ path: 'story.json', data: new TextEncoder().encode('null') }]).errors.length).toBe(1)
  })
  it('ignores a clue in an unreachable scene until its branch is restored', () => {
    const book = scene(),
      scenes = book.acts[0].scenes
    scenes.push({ id: 'siding', title: 'Siding' }, { id: 'office', title: 'Office' })
    scenes[0].next = ['office']
    book.investigation!.clues[0].scene = 'siding'
    expect([...openingScenes(scenes)]).toEqual(['hall', 'office'])
    expect(inspect(book, [], t).find((i) => i.target === 'train')?.text).toContain('No path')
    scenes[0].flow = [{ title: 'Search', goto: ['siding'] }]
    expect(openingScenes(scenes).size).toBe(3)
    expect(inspect(book, [], t).some((i) => i.target === 'train')).toBe(false)
  })
  it('offers typed repairs without changing free text or unrelated identifiers', () => {
    const book = scene()
    book.acts[0].scenes.push({ id: 'office', title: 'hall', next: ['hall', 'station'], npcs: ['hall'] })
    book.handouts = [{ id: 'hall', title: 'hall', scene: 'hall' }]
    const before = structuredClone(book)
    const selection = { kind: 'scene', ids: ['hall'] } as const
    expect(links(book, { kind: selection.kind, ids: [...selection.ids] })).toBe(4)
    expect(book).toEqual(before)
    links(book, { kind: 'scene', ids: ['hall'] }, 'station')
    expect(book.acts[0].scenes[1]).toMatchObject({ next: ['station'], title: 'hall', npcs: ['hall'] })
    expect(book.handouts[0]).toEqual({ id: 'hall', title: 'hall', scene: 'station' })
    expect(book.investigation!.clues.every((c) => c.scene === 'station')).toBe(true)
    links(book, { kind: 'fact', ids: ['platform'] }, 'other')
    expect(book.investigation!.clues[1].requires).toEqual(['other'])
  })
})

it.each(['en', 'fr'] as const)('plays both endings of the %s practice case after a missed search', (lang) => {
  const t = makeT(lang)
  const book = lastTrain(t)
  const graph = book.investigation!
  const accessible = openingScenes(book.acts.flatMap((a) => a.scenes))
  const result = readPack(unzipPack(zipPack(book, [])))
  expect(result.errors).toEqual([])
  expect(result.warnings).toEqual([])
  expect(inspect(book, [], t)).toEqual([])
  expect(layers(graph, accessible, 'ink')).toEqual(
    new Map([
      ['named', 1],
      ['lake', 1],
      ['save', 2],
      ['cross', 2],
    ]),
  )
  const alternative = graph.clues.filter((x) => x.id !== 'ledger').reverse()
  expect(reachable({ ...graph, clues: alternative }, accessible, 'ink')).toEqual(
    new Set(['named', 'lake', 'save', 'cross']),
  )
  expect(book.handouts![0].text).toContain(lang === 'fr' ? 'Quai 7' : 'Platform 7')
})

it('admits rectangular player maps with no secret terrain, origin or extra layers', () => {
  const view = { title: 'Platform', note: 'A damp platform', tiles: ['#d#', ' w.'] }
  expect(playerViewSchema.parse(view)).toEqual(view)
  for (const change of [
    { tiles: ['#s#'] },
    { tiles: ['#x#'] },
    { tiles: ['##', '...'] },
    { tiles: [] },
    { tiles: ['.'.repeat(49)] },
    { tiles: Array(37).fill('..') },
    { secret: [' x '] },
    { labels: [{ text: 'Keeper only' }] },
    { x: 7 },
  ]) {
    expect(playerViewSchema.safeParse({ ...view, ...change }).success).toBe(false)
  }
})
