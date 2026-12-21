import { describe, expect, it } from 'vitest'
import { PREGENS } from '@/characters/pregens/pregens'
import { defaults, draftSchema, newDraft, pregenFor, skillsFor, suggestParty } from './model'
import { asChoice, duration, fit, recommend, type Choice } from './recommend'
import { readStory } from './story'

const packs = import.meta.glob('/stories/*/story.json', { eager: true, import: 'default' })
const choices: Choice[] = Object.values(packs).map((pack) => {
  const story = readStory(pack, true)!
  return { story, id: story.meta.id, updatedAt: '' }
})
const silent = choices.find((c) => c.id === 'the-silent-light')!
const rural = choices.find((c) => c.id === 'le-miel-de-saint-fiacre')!

describe('first game preparation', () => {
  it('uses the reader fields of all the original packs', () => {
    expect(choices.length).toBeGreaterThanOrEqual(8)
    for (const { story } of choices) {
      expect(story.acts[0]?.scenes[0]?.readAloud.length).toBeGreaterThan(0)
      expect(story.overview?.mustNotMiss.length).toBeGreaterThan(0)
      expect(story.overview?.ifStuck.length).toBeGreaterThan(0)
      expect(duration(story.meta.duration)).toBeTruthy()
      expect(story.brief?.truth).toBeTruthy()
      expect(readStory(story)?.brief).toBeUndefined()
    }
  })

  it('discards broken optional fields without losing valid scenes and skips unplayable stories', () => {
    const story = readStory({
      meta: { title: 'Private', players: 'many', tags: 1 },
      acts: [{ scenes: [{ id: 'a', readAloud: ['A', {}, 'B'], flow: [null, { title: 'Look', roll: 4 }] }] }],
      overview: { secret: {}, mustNotMiss: [4, 'one'] }, npcs: [{ name: 'Nobody' }],
    })!
    expect(story.acts[0].scenes[0].readAloud).toEqual(['A', 'B'])
    expect(story.acts[0].scenes[0].flow).toMatchObject([{ title: 'Look', roll: undefined }])
    expect(story.overview?.mustNotMiss).toEqual(['one'])
    expect(story.npcs).toEqual([])
    expect(fit(story, defaults)).toMatchObject({ group: 'unknown', time: 'unknown' })
    expect(readStory(null)).toBeNull()
    expect(asChoice({ id: 's', updated_at: '', visibility: 'private', content: { ...story, acts: [], format: 'grimoire-story/1' } })).toBeNull()
  })

  it('distinguishes ranges, multiple evenings and unknown durations', () => {
    expect(duration(' 1 à 2 heures ')).toEqual({ sessions: 1, min: 1, max: 2 })
    expect(duration('2–3 hours')).toEqual({ sessions: 1, min: 2, max: 3 })
    expect(duration('2 séances de 3 à 4 heures')).toEqual({ sessions: 2, min: 3, max: 4 })
    expect(duration('2 sessions of 4 hours')).toEqual({ sessions: 2, min: 4, max: 4 })
    expect(duration('One evening')).toBeNull()
    expect(duration('4-1h')).toBeNull()
    for (const text of ['45 min', '45 minutes', '45mins']) {
      expect(duration(text)).toEqual({ sessions: 1, min: 0.75, max: 0.75 })
    }
    for (const text of ['90 min', '1 h 30', '1h30', '1 heure 30 minutes', '1 hour 30 min']) {
      expect(duration(text)).toEqual({ sessions: 1, min: 1.5, max: 1.5 })
    }
    expect(duration('45–60 minutes')).toEqual({ sessions: 1, min: 0.75, max: 1 })
    expect(duration('45 min to 1 h 30')).toEqual({ sessions: 1, min: 0.75, max: 1.5 })
    expect(duration('2 soirées de 1h15 à 2h')).toEqual({ sessions: 2, min: 1.25, max: 2 })
    expect(duration('3 sessions of 90 minutes')).toEqual({ sessions: 3, min: 1.5, max: 1.5 })
    for (const unknown of ['0 min', '2h65', '2', '45-30 min', '45 min maybe', '0 sessions of 45 min']) {
      expect(duration(unknown)).toBeNull()
    }
    expect(fit(silent.story, { ...defaults, hours: 2 }).time).toBe('tight')
    const multi = choices.find((c) => c.id === 'le-livre-de-l-envers')!
    expect(fit(multi.story, defaults).time).toBe('many')
    expect(fit(multi.story, { ...defaults, hours: 0 }).time).toBe('fit')
  })

  it('prioritizes language, group size, time and then tone, exposing compromises', () => {
    expect(recommend(choices, defaults, 'en')[0].id).toBe(silent.id)
    expect(recommend(choices, { ...defaults, players: 1 }, 'fr')[0].id).toBe('la-dame-de-trois-heures-dix')
    expect(recommend(choices, { ...defaults, tone: 'folk' }, 'fr')[0].id).toBe(rural.id)
    expect(recommend(choices, { ...defaults, players: 5 }, 'en')[0].fit.group).toBe('adapt')
    const multi = recommend(choices, { ...defaults, hours: 0 }, 'fr')[0]
    expect(duration(multi.story.meta.duration)?.sessions).toBeGreaterThan(1)
    expect(recommend(choices, { ...defaults, players: 3 }, 'fr')[0].fit.group).toBe('adapt')
    expect(recommend([silent], defaults, 'fr')[0].story.meta.lang).toBe('en')
    expect(recommend([], defaults, 'en')).toEqual([])
    expect(recommend(choices.slice().reverse(), defaults, 'fr')).toEqual(recommend(choices, defaults, 'fr'))
  })

  it('suggests distinct investigators, keeps chosen seats and covers useful checks', () => {
    const wanted = skillsFor(rural.story)
    const party = suggestParty(rural.story, 4)
    expect(new Set(party).size).toBe(4)
    expect(party).toEqual(suggestParty(rural.story, 4))
    const covered = new Set(party.flatMap((id) => pregenFor(id)!.skills.filter((skill) => wanted.has(skill))))
    expect(covered.size).toBeGreaterThan(4)
    expect(suggestParty(silent.story, 2, ['owned', party[0]])).toEqual(['owned', party[0]])
    expect(suggestParty(silent.story, 1)).toHaveLength(1)
    expect(suggestParty(silent.story, 99)).toHaveLength(PREGENS.length)
    const draft = newDraft(silent.story, defaults, '')
    expect(draftSchema.parse(draft).mode).toBe('guided')
    expect(newDraft(silent.story, { ...defaults, experience: 'experienced' }, '').mode).toBe('expert')
    expect(draftSchema.safeParse({ ...draft, party: [] }).success).toBe(false)
  })
})
