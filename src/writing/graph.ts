import { z } from 'zod'
import { CHARACTERISTICS, SKILL_BY_ID } from '@/rules/d100'
import sounds from '../../spec/sounds.json'
import type { T } from '@/i18n/t'
import type { FlowStep, Handout, PublicStory, Scene, StoryRoll } from '@/tools/scenarios/stories'

const optional = z.string().optional()
const flag = z.boolean().optional()
const entity = z.object({ id: z.string(), title: z.string() })
// Only the already-redacted rectangle is portable. Uncut geometry and the
// private map-editor layers stay on the Keeper's original device.
export const playerViewSchema = z
  .object({
    title: z.string().min(1).max(90),
    note: z.string().min(1).max(800),
    tiles: z
      .array(z.string().regex(/^[#.dw~"=:+ ]{1,48}$/))
      .min(1)
      .max(36),
  })
  .strict()
  .refine((v) => v.tiles.every((line) => line.length === v.tiles[0].length))
export type PlayerView = z.infer<typeof playerViewSchema>
export const graphSchema = z.object({
  conclusions: z.array(entity.extend({ ending: flag, exception: optional })),
  clues: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      scene: z.string(),
      conclusion: z.string(),
      requires: z.array(z.string()),
      source: optional,
      backup: optional,
      gated: flag,
      decoy: flag,
    }),
  ),
  roles: z.array(entity.extend({ connection: optional, secret: optional, goal: optional, required: flag })),
  places: z.array(
    entity.extend({
      scene: optional,
      danger: optional,
      description: optional,
      map: optional,
      playerView: playerViewSchema.optional(),
    }),
  ),
  props: z.array(
    z.object({
      handout: z.string(),
      style: z.enum(['letter', 'report', 'telegram', 'news']),
      interpretation: optional,
      credit: optional,
    }),
  ),
})
export type Graph = z.infer<typeof graphSchema>
export function emptyGraph(): Graph {
  return { conclusions: [], clues: [], roles: [], places: [], props: [] }
}
export type Step = FlowStep & { goto?: string[] }
export type Chapter = Omit<Scene, 'flow'> & {
  flow?: Step[]
  rolls?: StoryRoll[]
  next?: string[]
  ambience?: string[]
  sfx?: string[]
  images?: Array<{ src: string }>
  screen?: { image?: string; place?: string }
}
export type Act = { id: string; title: string; scenes: Chapter[] }
export interface Book extends PublicStory {
  format: 'grimoire-story/1'
  meta: PublicStory['meta'] & { tags?: string[] }
  acts: Act[]
  handouts?: Array<Handout & { image?: string }>
  sounds?: Array<{ id: string; file: string; kind: 'ambience' | 'sfx'; name?: string; credit?: string }>
  items?: Array<{ id: string; scene?: string }>
  investigation?: Graph
}
export type Area = 'premise' | 'scenes' | 'cast' | 'routes' | 'props' | 'roles' | 'preview' | 'editions'
export type Issue = { area: Area; target: string; text: string; blocking: boolean }
export const newId = (kind: string) => `${kind}-${crypto.randomUUID()}`
export function move<T>(rows: T[], i: number, step: -1 | 1) {
  const pos = i + step
  if (i < 0 || i >= rows.length || pos < 0 || pos >= rows.length) return rows
  const next = rows.slice()
  next.splice(pos, 0, ...next.splice(i, 1))
  return next
}

/** Separate clues are alternatives. Dependencies within a clue must all be
 * present. Cycles without an entry cannot add a fact. */
export function layers(graph: Graph, scenes: Set<string>, failed?: string) {
  const facts = new Map<string, number>()
  const existing = new Set(graph.conclusions.map((c) => c.id))
  for (;;) {
    let changed = false
    for (const clue of graph.clues) {
      if (clue.decoy || !clue.text.trim() || !existing.has(clue.conclusion) || !scenes.has(clue.scene)) continue
      if (clue.id === failed && !clue.backup?.trim()) continue
      const earliest = clue.requires.reduce((depth, id) => Math.max(depth, facts.get(id) ?? Infinity), 0) + 1
      if (earliest < (facts.get(clue.conclusion) ?? Infinity)) {
        facts.set(clue.conclusion, earliest)
        changed = true
      }
    }
    if (!changed) return facts
  }
}

export function reachable(graph: Graph, scenes: Set<string>, failed?: string) {
  return new Set(layers(graph, scenes, failed).keys())
}

/** Only a declared branch overrides the default link to the next scene. */
export function openingScenes(scenes: Array<{ id: string; next?: string[]; flow?: { goto?: string[] }[] }>) {
  const edges = new Map(
    scenes.map((s, i) => [
      s.id,
      [...(s.next ?? (scenes[i + 1] ? [scenes[i + 1].id] : [])), ...(s.flow ?? []).flatMap((f) => f.goto ?? [])],
    ]),
  )
  const reached = new Set<string>()
  if (scenes[0]) reached.add(scenes[0].id)
  for (const id of reached) for (const next of edges.get(id) ?? []) if (edges.has(next)) reached.add(next)
  return reached
}

export function inspect(book: Book, files: string[], t: T) {
  const issues: Issue[] = []
  const warn = (area: Area, target: string, text: string, blocking = false) =>
    issues.push({ area, target, text, blocking })
  const graph = book.investigation ?? emptyGraph()
  const scenes = book.acts.flatMap((a) => a.scenes)
  const ids = new Set(scenes.map((s) => s.id))
  const accessible = openingScenes(scenes)
  const facts = new Set(graph.conclusions.map((x) => x.id))
  const npcs = new Set(book.npcs?.map((n) => n.id))
  const docs = new Set(book.handouts?.map((h) => h.id))
  const badRef = (area: Area, key: string, id: string) =>
    warn(area, key, t('Référence introuvable · {id}', { id }), true)
  const asset = (area: Area, key: string, file?: string) => {
    if (file && !files.includes(file)) warn(area, key, t('Fichier manquant · {file}', { file }), true)
  }
  const unique = (area: Area, rows: { id: string }[]) => {
    const seen = new Set<string>()
    for (const row of rows) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(row.id))
        warn(area, row.id, t('Identifiant invalide · {id}', { id: row.id }), true)
      if (seen.has(row.id)) warn(area, row.id, t('Identifiant en double · {id}', { id: row.id }), true)
      seen.add(row.id)
    }
  }
  unique('scenes', scenes)
  unique('scenes', book.acts)
  unique('roles', graph.roles)
  unique('cast', book.npcs ?? [])
  unique('cast', graph.places)
  unique('props', book.handouts ?? [])
  unique('routes', graph.conclusions)
  unique('routes', graph.clues)
  if (!book.meta.title.trim()) warn('premise', 'title', t('Donne un titre au scénario.'), true)
  if (!book.overview?.secret?.trim()) warn('premise', 'secret', t('Quelle vérité le groupe peut-il découvrir ?'))
  if (!book.acts[0]?.scenes.length) warn('scenes', '', t('Ajoute une scène d’ouverture.'), true)
  for (const s of scenes) {
    if (!s.title.trim()) warn('scenes', s.id, t('Une scène a besoin d’un titre.'), true)
    for (const id of [...(s.next ?? []), ...(s.flow ?? []).flatMap((f) => f.goto ?? [])])
      if (!ids.has(id)) badRef('scenes', s.id, id)
    for (const id of s.npcs ?? []) if (!npcs.has(id)) badRef('scenes', s.id, id)
    for (const id of s.handouts ?? []) if (!docs.has(id)) badRef('scenes', s.id, id)
    if (!accessible.has(s.id))
      warn('scenes', s.id, t('Aucune scène accessible ne mène à “{name}”.', { name: s.title }))
    for (const key of ['ambience', 'sfx'] as const) {
      for (const id of s[key] ?? [])
        if (
          !sounds[key].some((row) => row.id === id) &&
          !book.sounds?.some((row) => row.id === id && row.kind === key)
        ) {
          warn('scenes', s.id, t('Son inconnu · {id}', { id }))
        }
    }
    const checks = [...(s.rolls ?? []), ...(s.flow ?? []).flatMap((step) => (step.roll ? [step.roll] : []))]
    for (const check of checks) {
      for (const key of check.options ?? []) {
        if (!SKILL_BY_ID.has(key.split(':')[0]) && !CHARACTERISTICS.some((code) => key === code)) {
          warn('scenes', s.id, t('Compétence inconnue · {id}', { id: key }))
        }
      }
      if (check.against?.npc && !npcs.has(check.against.npc)) badRef('scenes', s.id, check.against.npc)
    }
    for (const image of s.images ?? []) asset('scenes', s.id, image.src)
    asset('scenes', s.id, s.screen?.image)
  }
  for (const p of graph.places) {
    if (p.scene && !ids.has(p.scene)) badRef('cast', p.id, p.scene)
    asset('cast', p.id, p.map)
    if (
      p.playerView &&
      (!p.playerView.note.trim() ||
        !p.playerView.title.trim() ||
        !playerViewSchema.safeParse(p.playerView).success)
    )
      warn('cast', p.id, t('Vérifie le plan des joueurs, le nom de la salle et sa description.'), true)
  }
  for (const doc of book.handouts ?? []) {
    if (doc.scene && !ids.has(doc.scene)) badRef('props', doc.id, doc.scene)
    asset('props', doc.id, doc.image)
  }
  for (const item of graph.props) if (!docs.has(item.handout)) badRef('props', item.handout, item.handout)
  for (const sound of book.sounds ?? []) asset('scenes', sound.id, sound.file)
  for (const clue of graph.clues) {
    if (!ids.has(clue.scene)) badRef('routes', clue.id, clue.scene)
    for (const id of [clue.conclusion, ...clue.requires]) if (!facts.has(id)) badRef('routes', clue.id, id)
    if (!clue.text.trim()) warn('routes', clue.id, t('Décris ce que révèle cet indice.'))
  }
  const path = reachable(graph, accessible)
  const outcomes = graph.conclusions.filter((c) => c.ending && !c.exception)
  for (const c of graph.conclusions) {
    if (!path.has(c.id) && !c.exception?.trim())
      warn(
        'routes',
        c.id,
        t('Aucun chemin depuis l’ouverture vers “{name}”. Vérifie les conditions ou ajoute une piste.', {
          name: c.title,
        }),
      )
  }
  for (const clue of graph.clues) {
    if (!clue.decoy && accessible.has(clue.scene) && clue.requires.some((id) => !path.has(id))) {
      warn('routes', clue.id, t('Les conditions de cet indice ne peuvent pas être réunies.'))
    }
    if (!clue.gated || clue.backup?.trim() || clue.decoy) continue
    const without = reachable(graph, accessible, clue.id)
    for (const end of outcomes)
      if (path.has(end.id) && !without.has(end.id))
        warn(
          'routes',
          clue.id,
          t('Ce jet peut bloquer la fin “{name}”. Ajoute une autre source.', { name: end.title }),
        )
  }
  return issues
}
