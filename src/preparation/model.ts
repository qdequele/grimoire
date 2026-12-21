import { z } from 'zod'
import { PREGENS } from '@/characters/pregens/pregens'
import type { KeeperStory } from './story'

export const settingsSchema = z.object({
  players: z.number().int().min(1).max(PREGENS.length),
  hours: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(0)]), // 0 = several evenings
  experience: z.enum(['first', 'some', 'experienced']),
  venue: z.enum(['table', 'online', 'hybrid']),
  tone: z.enum(['classic', 'folk', 'gothic', 'cosmic']),
})

export const draftSchema = z.object({
  settings: settingsSchema,
  party: z.array(z.string().min(1)).min(1).max(PREGENS.length),
  mode: z.enum(['guided', 'standard', 'expert']),
  checked: z.array(z.string()),
  notes: z.record(z.string(), z.string()),
  storyUpdatedAt: z.string(),
  roles: z.record(z.string(), z.string()).optional(),
}).refine((value) => value.settings.players === value.party.length)

export type Settings = z.infer<typeof settingsSchema>
export type Draft = z.infer<typeof draftSchema>
export type Mode = Draft['mode']
export const defaults: Settings = { players: 4, hours: 3, experience: 'first', venue: 'table', tone: 'classic' }

export const pregenFor = (seat: string) => PREGENS.find((p) => `p:${p.id}` === seat)

export function skillsFor(story: KeeperStory): Set<string> {
  const skills = new Set<string>()
  for (const { scenes } of story.acts) {
    for (const { flow, rolls } of scenes) {
      for (const roll of [...flow.map((step) => step.roll), ...rolls]) {
        for (const skill of roll?.options ?? []) skills.add(skill.split(':')[0])
      }
    }
  }
  return skills
}

/** Cover as many different authored checks as possible. Among equally useful
 * choices prefer a new profession, then higher skill values and roster order. */
export function suggestParty(story: KeeperStory, count: number, keep: string[] = []): string[] {
  const party = keep.slice(0, count)
  const wanted = skillsFor(story)
  const covered = new Set<string>()
  const occupations = new Set<string>()
  function addSkills(seat: string) {
    const p = pregenFor(seat)
    if (!p) return
    occupations.add(p.occupation)
    p.skills.forEach((s) => covered.add(s))
  }
  party.forEach(addSkills)
  while (party.length < count) {
    let best = ''
    let high = -1
    for (const p of PREGENS) {
      const key = `p:${p.id}`
      if (party.includes(key)) continue
      const score = p.skills.reduce((sum, s) => sum + (wanted.has(s)
        ? (covered.has(s) ? 0 : 10000) + (p.values[s] ?? 0) : 0), occupations.has(p.occupation) ? 0 : 1000)
      if (score > high) {
        high = score
        best = key
      }
    }
    if (!best) break
    party.push(best)
    addSkills(best)
  }
  return party
}

export function newDraft(story: KeeperStory, settings: Settings, updatedAt: string): Draft {
  return {
    settings, party: suggestParty(story, settings.players), storyUpdatedAt: updatedAt,
    mode: settings.experience === 'first' ? 'guided' : settings.experience === 'some' ? 'standard' : 'expert',
    checked: [], notes: {},
  }
}

export function partyNames(party: string[], characters: Array<{ id: string; name: string | null }>) {
  return party.map((key) => pregenFor(key)?.name ?? characters.find((row) => row.id === key)?.name)
}
