import type { StoryRow } from '@/stories/api'
import { langCode } from '@/stories/languages'
import type { Settings } from './model'
import { readStory, type KeeperStory } from './story'

/** Treat unknown prose conservatively. Never collapse a two-evening case into
 * the number of hours printed for a single session. */
export function duration(value?: string) {
  const match = value?.trim().toLowerCase().match(
    /^(?:(\d+)\s+(?:séances?|sessions?)\s+(?:(?:de|of)\s+)?)?(\d+)\s*(?:[-–—à]\s*(\d+)\s*)?(?:h|heures?|hours?)$/,
  )
  if (!match) return null
  const sessions = Number(match[1] ?? 1)
  const min = Number(match[2])
  const max = Number(match[3] ?? min)
  return sessions > 0 && min > 0 && max >= min ? { sessions, min, max } : null
}

const tones: Record<Settings['tone'], RegExp> = {
  classic: /enquête|investigation|classic/i,
  gothic: /fantôme|gothic|gothique|haunt/i,
  cosmic: /cosmi/i,
  folk: /folk|rural|campagne|village/i,
}

export interface Choice {
  id: string
  updatedAt: string
  story: KeeperStory
}

export function asChoice(row: Pick<StoryRow, 'id' | 'updated_at' | 'content' | 'visibility'>): Choice | null {
  const story = readStory(row.content, row.visibility === 'marketplace')
  const firstScene = row.content.acts[0]?.scenes[0]?.id
  if (!story || !firstScene || story.acts[0]?.scenes[0]?.id !== firstScene) return null
  return { id: row.id, updatedAt: row.updated_at, story }
}

export function fit(story: KeeperStory, settings: Settings) {
  const { players, hours, experience, tone } = settings
  const { meta, acts } = story
  const { min, max } = meta.players ?? {}
  const distance = Math.max(0, (min ?? players) - players, players - (max ?? players))
  const group = distance > 0 ? 'adapt' : min && max ? 'fit' : 'unknown'
  const length = duration(meta.duration)
  const time = !length ? 'unknown'
    : !hours ? 'fit'
    : length.sessions > 1 ? 'many'
    : length.min > hours ? 'long'
    : length.max > hours ? 'tight' : 'fit'
  const atmosphere = story.brief?.tones.includes(tone) ?? meta.tags.some((tag) => tones[tone].test(tag))
  const scenes = acts.reduce((sum, a) => sum + a.scenes.length, 0)
  const short = scenes <= 6 || meta.tags.includes('introductory')

  // Headcount, then available time, then preferences. The venue changes
  // setup advice only. All of these investigations work around a table or online.
  const groupCost = group === 'fit' ? 0 : group === 'unknown' ? 50 : 100 + distance * 10
  const timeCost = { fit: 0, tight: 2, unknown: 4, long: 6, many: 8 }[time]
  const preferences = Number(atmosphere) * 2 + Number(hours > 0 && experience === 'first' && short)
    + Number(!hours && length && length.sessions > 1) * 3
  return { group, time, atmosphere, short, scenes, score: groupCost + timeCost - preferences / 4 }
}

export function recommend(choices: Choice[], settings: Settings, language: string) {
  return choices.map((choice) => ({ ...choice, fit: fit(choice.story, settings) })).sort((a, b) =>
    Number(langCode(b.story.meta.lang) === language) - Number(langCode(a.story.meta.lang) === language)
    || a.fit.score - b.fit.score
    || a.story.meta.title.localeCompare(b.story.meta.title, language)
    || a.id.localeCompare(b.id),
  )
}
