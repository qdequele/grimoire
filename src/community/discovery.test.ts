import { describe, it, expect } from 'vitest'
import { discover, editorial, emptySearch, type Entry, communityEntry } from './discovery'

const meta = {
  id: 'train',
  title: 'Train',
  lang: 'fr-FR',
  era: '1920',
  players: { min: 2, max: 4 },
  contentWarnings: ['Noyade', 'Mémoire effacée'],
  duration: '2–3 h',
}
const [story] = editorial('s', { meta, acts: [] }, false, 'Impression')
const other = communityEntry({
  id: 'p',
  meta: { ...meta, title: 'A', duration: '2 séances de 2 h' },
  tone: 'classic',
  level: 'some',
  credit: 'Author',
  access: 'Texte seul',
  license: 'personal-play',
  published: '2026-01-01',
  mine: false,
  played: false,
  reviews: [{ id: 'review', spoiler: true, body: null }],
})
const find = (filters: Partial<typeof emptySearch>, entries: Entry[] = [other, story]) =>
  discover(entries, { ...emptySearch, ...filters }, 'fr').map((e) => e.id)

describe('finding the next investigation', () => {
  it('gives editorial choices priority regardless of review volume', () => {
    expect(find({})).toEqual(['s', 'p'])
    expect(find({ played: 'new' }, [{ ...story, played: true }, other])).toEqual(['p'])
    expect(
      find({ lang: 'fr', level: 'some', tone: 'classic', hours: 'many', access: 'texte', era: '1920' }),
    ).toEqual(['p'])
  })
  it('uses the maximum length, separates multi-session cases and respects inclusive counts', () => {
    expect(find({ players: '2', hours: '3' })).toEqual(['s'])
    expect(find({ players: '4', hours: '2' })).toEqual([])
    expect(find({ players: '5' })).toEqual([])
    expect(find({ lang: 'en' })).toEqual([])
  })
  it('handles accents and does not infer that omitted warnings are safe', () => {
    expect(find({ avoid: ' feu, memoire ' })).toEqual([])
    expect(find({ avoid: 'feu' }, [{ ...story, meta: { ...meta, contentWarnings: [] } }, other])).toEqual(['p'])
    expect(find({ access: 'impression, son' })).toEqual([])
  })
})
