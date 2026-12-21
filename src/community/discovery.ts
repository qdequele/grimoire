import type { Settings } from '@/preparation/model'
import { duration } from '@/preparation/recommend'
import { readStory } from '@/preparation/story'
import type { StoryContent } from '@/stories/api'
import { langCode } from '@/stories/languages'

export type Tone = Settings['tone']
export type Level = Settings['experience']
type Meta = StoryContent['meta']
export type Publication = {
  id: string
  meta: Meta
  credit: string
  access: string
  tone: Tone
  level: Level
  license: string
  published: string
  mine: boolean
  played: boolean
  reviews: Array<{ id: string; spoiler: boolean; body: string | null }>
}
export interface Entry {
  id: string
  meta: Meta
  tones: Tone[]
  level?: Level
  access: string
  played: boolean
  publication?: Publication
}
export const emptySearch = {
  lang: '',
  players: '',
  hours: '',
  tone: '',
  level: '',
  access: '',
  avoid: '',
  era: '',
  played: '',
}
export type Search = typeof emptySearch

export function editorial(id: string, content: unknown, played: boolean, access: string): Entry[] {
  const story = readStory(content, true)
  if (!story) return []
  const { meta, brief, acts } = story
  const scenes = acts.reduce((n, a) => n + a.scenes.length, 0)
  return [
    {
      id,
      meta,
      played,
      access,
      tones: brief?.tones ?? [],
      level: meta.tags.includes('introductory') || scenes <= 6 ? 'first' : scenes <= 12 ? 'some' : 'experienced',
    },
  ]
}
export function communityEntry(publication: Publication): Entry {
  const { id, meta, tone, level, access, played } = publication
  return { id, meta, tones: [tone], level, access, played, publication }
}

const normalized = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
const words = (s: string) => s.split(',').map(normalized).filter(Boolean)

/** Unknown duration, headcount or warning information cannot meet a hard
 * constraint. Keep the editor's library visible and never rank by reviews. */
export function discover(entries: Entry[], filters: Search, lang: string) {
  const f = filters
  const avoid = words(f.avoid)
  const needs = words(f.access)
  return entries
    .filter(({ meta, tones, level, access, played }) => {
      if (f.lang && f.lang !== langCode(meta.lang)) return false
      if (f.played && played !== (f.played === 'played')) return false
      if (f.players) {
        const { min, max } = meta.players ?? {}
        if (!min || !max || min > Number(f.players) || max < Number(f.players)) return false
      }
      if (f.hours) {
        const d = duration(meta.duration)
        if (!d || (f.hours === 'many' ? d.sessions < 2 : d.sessions > 1 || d.max > Number(f.hours))) return false
      }
      if (f.level && level !== f.level) return false
      if (f.tone && !tones.some((t) => t === f.tone)) return false
      if (f.era && normalized(meta.era ?? '') !== normalized(f.era)) return false
      if (needs.some((word) => !normalized(access).includes(word))) return false
      if (
        avoid.length &&
        (!meta.contentWarnings?.length ||
          avoid.some((word) => normalized(meta.contentWarnings!.join(' ')).includes(word)))
      )
        return false
      return true
    })
    .sort(
      (a, b) =>
        Number(langCode(b.meta.lang) === lang) - Number(langCode(a.meta.lang) === lang) ||
        Number(a.played) - Number(b.played) ||
        Number(!!a.publication) - Number(!!b.publication) ||
        a.meta.title.localeCompare(b.meta.title, lang),
    )
}
