import { z } from 'zod'
import { PREGENS } from '@/characters/pregens/pregens'

const settingsSchema = z.object({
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

export type Draft = z.infer<typeof draftSchema>
export type Mode = Draft['mode']

export const pregenFor = (seat: string) => PREGENS.find((p) => `p:${p.id}` === seat)

/** A party and the keeper's notes, as `keeper_preparations` stores them. Keeps what an older draft had. */
export function draftOf(party: string[], notes: string, storyUpdatedAt: string, previous?: Draft): Draft {
  const { general: _old, ...others } = previous?.notes ?? {}
  return {
    settings: { hours: 3, experience: 'some', venue: 'table', tone: 'classic', ...previous?.settings, players: party.length },
    mode: previous?.mode ?? 'standard',
    checked: previous?.checked ?? [],
    ...(previous?.roles ? { roles: previous.roles } : {}),
    party,
    notes: notes.trim() ? { ...others, general: notes } : others,
    storyUpdatedAt,
  }
}
