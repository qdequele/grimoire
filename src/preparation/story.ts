import { graphSchema } from '@/writing/graph'
import { z } from 'zod'
import { libraryBriefs, type LibraryBrief } from './library'
import type { PublicStory } from '@/tools/scenarios/stories'

// The public reader normally consumes validated, bundled packs. Imported and
// older stories can have missing or malformed optional sections. Read only the
// fields used here and keep valid entries beside a broken one.
const text = z.string().optional().catch(undefined)
const number = z.number().optional().catch(undefined)
const headcount = z.int().positive().optional().catch(undefined)
const flag = z.boolean().optional().catch(undefined)
const id = z.string().trim().min(1)
function list<T extends z.ZodType>(item: T) {
  return z.array(item.optional().catch(undefined))
    .transform((values) => values.filter((x) => x !== undefined)).catch(() => [])
}
const lines = list(z.string().trim().min(1))
const stats = z.record(z.string(), z.number()).optional().catch(undefined)
const notes = list(z.object({ title: text, items: lines }))
export const rollSchema = z.object({
  type: z.enum(['skill', 'characteristic', 'luck', 'san', 'damage', 'opposed', 'group']),
  options: lines, label: text, san: text, dice: text, bonus: number,
  difficulty: z.enum(['regular', 'hard', 'extreme']).optional().catch(undefined),
  against: z.object({ npc: text, skill: text }).optional().catch(undefined),
})
const roll = rollSchema.optional().catch(undefined)

const scene = z.object({
  id,
  title: z.string().catch(''),
  lead: text,
  readAloud: lines,
  next: lines.optional(),
  rolls: list(rollSchema),
  flow: list(
    z.object({
      title: z.string().catch(''),
      text,
      roll,
      test: text,
      success: text,
      failure: text,
      pushed: text,
      extra: text,
      branch: text,
      goto: lines,
    }),
  ),
  notes,
  notesAfter: notes,
  notesFirst: flag,
  callout: text,
  npcs: lines,
  handouts: lines,
  optional: flag,
  ambience: lines,
  sfx: lines,
  screen: z.object({ place: text, preset: text, time: text }).optional().catch(undefined),
})

const reader = z.object({
  investigation: graphSchema.optional().catch(undefined),
  meta: z.object({
    id: z.string().catch(''), title: z.string().catch(''), lang: z.string().catch(''),
    summary: text, duration: text, era: text, setting: text, author: text, license: text,
    players: z.object({ min: headcount, max: headcount }).optional().catch(undefined),
    contentWarnings: lines, tags: lines,
  }),
  overview: z.object({
    secret: text, steps: lines, mustNotMiss: lines, branches: lines, ifStuck: lines, keeperTips: lines,
  }).optional().catch(undefined),
  acts: list(z.object({ id: z.string().catch(''), title: z.string().catch(''), scenes: list(scene) })),
  npcs: list(z.object({
    id, name: z.string(), role: text, kind: text, description: text, personality: text, knows: lines,
    characteristics: stats, hp: number, dodge: number, damageBonus: text, build: number, sanLoss: text,
    armor: z.union([z.number(), z.string()]).optional().catch(undefined), attacksPerRound: number,
    attacks: list(z.object({ name: z.string(), skill: number, damage: text, note: text })), skills: stats,
    special: z.union([z.string(), z.array(z.string())]).optional().catch(undefined),
  })),
  handouts: list(z.object({ id, title: z.string(), text, scene: text, image: text })),
  knowledge: list(z.object({ need: z.string(), best: text, backup: text })),
  trackers: list(z.object({ id, label: z.string(), max: number, unit: text, help: text })),
}) satisfies z.ZodType<PublicStory>

export type KeeperStory = z.infer<typeof reader> & { brief?: LibraryBrief }
export type KeeperScene = z.infer<typeof scene>

export function readStory(content: unknown, original = false): KeeperStory | null {
  const result = reader.safeParse(content)
  if (!result.success) return null
  return original ? { ...result.data, brief: libraryBriefs.get(result.data.meta.id) } : result.data
}
