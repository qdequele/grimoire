import type { T } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import { CHARACTERISTICS } from '@/rules/d100'
import { describeCheck } from '@/sessions/authored'
import { sceneRoutes } from '@/sessions/leads'
import { characteristicName, skillOf } from '@/tools/scenarios/rollText'
import type { Summary } from './kit'

const lines = (...items: Array<string | undefined | false>) => items.filter(Boolean).join('\n')

/** The standalone reader has no app bundle or translation catalogue. Render
 * check instructions at download time, retaining structured data for reuse. */
export function offlineStory(t: T, story: KeeperStory) {
  return {
    ...story,
    acts: story.acts.map((act) => ({
      ...act,
      scenes: act.scenes.map((s) => ({
        ...s,
        flow: s.flow.map((step) => ({
          ...step,
          instruction: step.roll && describeCheck(t, step.roll, story),
        })),
        instructions: s.rolls.map((roll) => describeCheck(t, roll, story)),
      })),
    })),
    clueText: clueText(t, story),
  }
}

export function clueText(t: T, story: KeeperStory) {
  const routes = sceneRoutes(story)
  const titles = new Map(story.acts.flatMap((a) => a.scenes.map((s) => [s.id, s.title] as const)))
  const graph = story.investigation
  const conclusions = new Map(graph?.conclusions.map((c) => [c.id, c.title]))
  const name = (id: string) => conclusions.get(id) ?? id
  return [
    ...story.knowledge.map((k) => lines(k.need, k.best, k.backup)),
    ...(graph?.clues.map((c) =>
      lines(
        [
          titles.get(c.scene) ?? c.scene,
          !routes.has(c.scene) && t('Hors parcours · à improviser'),
          c.decoy && t('Fausse piste'),
        ]
          .filter(Boolean)
          .join(' · '),
        c.text + ' → ' + name(c.conclusion),
        !!c.requires.length && t('Prérequis') + ' · ' + c.requires.map(name).join(' · '),
        c.source && t('Source principale') + ' · ' + c.source,
        c.backup && t('Piste de secours') + ' · ' + c.backup,
      ),
    ) ?? []),
  ].join('\n\n')
}

export function keeperText(t: T, story: KeeperStory, summary: Summary) {
  const book = offlineStory(t, story)
  const scenes = book.acts.flatMap((a) => a.scenes)
  const destinations = new Map(scenes.map((s) => [s.id, s.title]))
  const links = (ids?: string[]) => ids?.map((id) => '→ ' + (destinations.get(id) ?? id)).join(' · ')
  return [
    book.overview?.secret,
    ...(book.overview?.steps ?? []),
    ...(book.overview?.mustNotMiss ?? []),
    ...(book.overview?.branches ?? []),
    ...(book.overview?.ifStuck ?? []),
    ...(book.overview?.keeperTips ?? []),
    ...scenes.map((s) =>
      lines(
        s.title,
        s.lead,
        ...s.readAloud,
        ...s.flow.map((f) =>
          lines(
            f.title,
            f.text,
            f.instruction,
            f.test,
            f.success,
            f.failure,
            f.pushed,
            f.extra,
            f.branch,
            links(f.goto),
          ),
        ),
        ...s.instructions,
        ...[...s.notes, ...s.notesAfter].map((n) => lines(n.title, ...n.items)),
        s.callout,
        links(s.next),
      ),
    ),
    ...book.npcs.map((p) => lines(p.name, p.role, p.description, p.personality, ...p.knows)),
    ...summary.party.map((p) =>
      Array.isArray(p.continuity) && p.continuity.length
        ? lines(p.name, ...p.continuity.map((row) => row?.label))
        : undefined,
    ),
    summary.memo,
    ...Object.values(summary.notes),
  ]
    .filter(Boolean)
    .join('\n\n')
}

// Player-facing print jobs use positive selections. Never print the DOM or
// serialize an entire investigator, manuscript or private note.
export function sheetText(t: T, investigator: Summary['party'][number]) {
  const { occupation, characteristics, skills, points } = investigator
  const stats = [
    t('PV') + ' ' + points.pv,
    'SAN ' + points.san,
    t('PM') + ' ' + points.pm,
    t('Chance') + ' ' + points.chance,
  ]
  return lines(
    occupation,
    stats.join(' · '),
    CHARACTERISTICS.filter((k) => typeof characteristics?.[k] === 'number')
      .map((k) => characteristicName(t, k) + ' ' + characteristics![k])
      .join(' · '),
    ...Object.entries(skills ?? {})
      .filter(([, n]) => typeof n === 'number')
      .map(([k, n]) => skillOf(t, k) + ' · ' + n)
      .sort((a, b) => a.localeCompare(b, t.lang)),
  )
}

export function sharedText(summary: Summary) {
  return summary.shared.map((d) => lines(d.title, d.body)).join('\n\n')
}
