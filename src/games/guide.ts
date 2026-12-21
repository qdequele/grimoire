import type { Session } from '@/sessions/model'
import { leads, sceneRoutes } from '@/sessions/leads'
import type { T } from '@/i18n/t'
import { skillName } from '@/i18n/t'
import { CATALOG } from '@/items/catalog'
import { documentItemId } from '@/items/documents'
import type { StoryItemChoice } from '@/items/GiveItemDialog'
import type { Draft } from '@/preparation/model'
import type { KeeperScene, KeeperStory } from '@/preparation/story'
import { CHARACTERISTIC_INFO, SKILLS } from '@/rules/d100'
import { namesOf } from '@/tools/scenarios/StoryText'
import sounds from '../../spec/sounds.json'
import type { TableMember } from './TableLinksDialog'

export function categories(t: T) {
  return {
    scene: t('Scènes'), clue: t('Indices'), npc: t('Personnages'), handout: t('Documents'),
    note: t('Mes notes privées'), investigator: t('Investigateurs'), rule: t('Règles'),
    sound: t('Sons'), item: t('Objets'),
  }
}
export type Category = keyof ReturnType<typeof categories>

export interface Entry {
  kind: Category
  id: string
  title: string
  lines: string[]
  here: boolean
  search: string
}

export function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, ' ')
    .replace(/œ/g, 'oe').replace(/\s+/g, ' ').trim()
}

function ruleCards(t: T) {
  return [
    [t('Jet de compétence · d100'), t('Demande ce que veut obtenir le joueur et annonce le risque. Compare le résultat à la compétence. À 60 %, les seuils de réussite normale, majeure et extrême sont 60, 30 et 12.')],
    [t('Jet redoublé'), t('Après un échec, demande ce que l’investigateur fait autrement. Si un nouvel essai est possible, annonce la conséquence plus grave avant de relancer.')],
    [t('Santé mentale · SAN'), t('Décris ce que perçoit le personnage. Lis les deux pertes prévues dans la scène. Applique la première si le test réussit, la seconde en cas d’échec.')],
    [t('Dé bonus ou malus'), t('Conserve le dé des unités et lance une dizaine supplémentaire. Garde le meilleur résultat avec un bonus, le pire avec un malus.')],
    [t('Chance'), t('Quand seule la fortune décide, demande un test de Chance. Pour le groupe, identifie d’abord qui a le moins de Chance.')],
  ]
}

export interface GuideInput {
  story: KeeperStory
  scene?: KeeperScene
  notes?: Draft['notes']
  party: TableMember[]
  items: StoryItemChoice[]
}

/** Everything stays in memory in the Keeper's window. In particular, results
 * are independent from the audience used by the companion and screen. */
export function buildIndex(t: T, { story, scene, notes, party, items }: GuideInput): Entry[] {
  const names = namesOf(story)
  const plain = (value: string) => value
    .replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => label || names.scene.get(id) || id)
    .replace(/\{\{(npc|handout):([\w-]+)\}\}/g,
      (_, kind: 'npc' | 'handout', id) => names[kind].get(id) || id)
    .replace(/\*/g, '')
  const labels = categories(t)
  const entries: Entry[] = []
  function add(kind: Category, id: string, title: string, fields: (string | undefined)[], here = false) {
    const lines = fields.filter((x): x is string => !!x)
    const search = normalize([title, labels[kind], id, ...lines.map(plain)].join(' '))
    entries.push({ kind, id, title, lines, here, search })
  }

  for (const act of story.acts) {
    for (const s of act.scenes) {
      add('scene', s.id, s.title, [
        act.title, s.lead, ...s.readAloud, ...s.flow.flatMap((f) =>
          [f.title, f.text, f.roll?.label, f.test, f.success, f.failure, f.pushed, f.extra, f.branch]),
        ...[...s.notes, ...s.notesAfter].flatMap((n) => [n.title, ...n.items]), s.callout,
      ], s.id === scene?.id)
    }
  }
  for (const npc of story.npcs) {
    add('npc', npc.id, npc.name, [npc.role, npc.description, npc.personality, ...npc.knows], scene?.npcs.includes(npc.id))
  }
  for (const h of story.handouts) {
    add('handout', h.id, h.title, [h.text], !!scene && (h.scene === scene.id || scene.handouts.includes(h.id)))
  }
  const overview = story.overview
  if (overview?.secret) add('clue', 'secret', t('Le secret'), [overview.secret])
  overview?.mustNotMiss.forEach((value, i) => {
    const heading = value.match(/^\*\*(.+?)\*\*/)?.[1]
    add('clue', `clue-${i}`, heading ? plain(heading) : t('Indice {n}', { n: i + 1 }), [value],
      !!scene && value.includes(`[[${scene.id}`))
  })
  for (const clue of story.investigation?.clues ?? []) {
    const conclusion = story.investigation?.conclusions.find((c) => c.id === clue.conclusion)
    add('clue', 'route-' + clue.id, conclusion?.title || clue.text, [clue.text, clue.source, clue.backup], scene?.id === clue.scene)
  }
  story.knowledge.forEach((k, i) => add('clue', `lead-${i}`, plain(k.need), [k.best, k.backup]))
  for (const [key, value] of Object.entries(notes ?? {})) {
    const id = key.slice(6)
    if (value) add('note', key, key === 'general' ? t('Mes notes privées') : names.scene.get(id) ?? id, [value],
      key === 'general' || id === scene?.id)
  }
  for (const member of party) add('investigator', member.id, member.name, [member.player], true)
  for (const { itemId, card } of items) {
    if (!story.handouts.some((h) => documentItemId(h.id) === itemId)) add('item', itemId, card.name, [card.text, card.document, card.weapon?.damage])
  }
  for (const [title, body] of ruleCards(t)) add('rule', title, title, [body])
  for (const [key, c] of Object.entries(CHARACTERISTIC_INFO)) add('rule', key, t(c.name), [t(c.short), t(c.what)])
  for (const skill of SKILLS) add('rule', skill.id, skillName(t, skill.id), [t(skill.what)])
  for (const sound of [...sounds.ambience, ...sounds.sfx]) {
    const here = scene?.ambience.includes(sound.id) || scene?.sfx.includes(sound.id)
    add('sound', sound.id, sound.name[t.lang], [here ? t('Son proposé dans la scène actuelle.') : t('Disponible dans le panneau Sons.')], here)
  }
  for (const { id, card } of CATALOG) {
    add('item', `catalog-${id}`, t(card.name), [card.text && t(card.text), card.weapon?.damage, card.ammo])
  }
  return entries
}

/** All query words must match. Exact names come first, then prefixes, then
 * title matches. Use scene relevance for ties and for browsing a category. */
export function search(index: Entry[], query: string, category?: Category) {
  const needle = normalize(query)
  const words = needle.split(' ')
  return index.filter((e) => (!category || e.kind === category) && words.every((word) => e.search.includes(word)))
    .map((entry) => {
      const title = normalize(entry.title)
      const score = title === needle ? 6 : title.startsWith(needle) ? 4 : title.includes(needle) ? 2 : 0
      return { entry, score: score + Number(entry.here) }
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.entry)
}

export function helpTopics(t: T, story: KeeperStory, scene?: KeeperScene, seen?: Session['discoveries']) {
  const overview = story.overview
  const local = (entries: string[] = []) => entries.find((s) => scene && (
    s.includes(`[[${scene.id}`) || scene.npcs.some((id) => s.includes(`{{npc:${id}}}`))
  )) ?? entries[0]
  const person = story.npcs.find((n) => scene?.npcs.includes(n.id))
  const failure = scene?.flow.find((step) => step.failure)
  const options = story.investigation
    ? leads(story.investigation, seen, sceneRoutes(story))
        .filter(({ status, clue }) => status === 'available' && !clue.decoy && clue.backup)
    : []
  const alternate = (options.find(({ clue }) => clue.scene === scene?.id) ?? options[0])?.clue
  const backup = story.knowledge.find((k) => k.backup)
  const topics = [
    {
      label: t('Le groupe est perdu'),
      advice: t('Demande ce que chacun tient pour certain, puis fais ressortir une contradiction.'),
      example: local(overview?.ifStuck) ?? scene?.lead,
    },
    {
      label: t('Un indice a été manqué'),
      advice: t('Fais parvenir le même fait par une autre voie. Laisse la première tentative avoir un coût.'),
      example: alternate?.backup ?? local(overview?.mustNotMiss) ?? backup?.backup ?? failure?.failure,
    },
    {
      label: t('Une action imprévue'),
      advice: t('Demande le résultat recherché. Décide du risque avant le jet et déplace une piste si nécessaire.'),
      example: local(overview?.branches) ?? failure?.failure,
    },
    {
      label: t('J’ai besoin d’un personnage'),
      advice: person ? t('Fais entrer ce témoin avec une raison de parler et une raison de partir.')
        : t('Camille, employé de nuit, a entendu des pas. Camille veut aider, mais craint de perdre son emploi.'),
      example: person && [person.name, person.personality ?? person.role, person.knows[0]].filter(Boolean).join(' · '),
    },
    {
      label: t('Le rythme ralentit'),
      advice: t('Résume ce qui a changé, avance la menace d’un cran et demande qui agit en premier.'),
      example: story.trackers.find((tr) => tr.help)?.help ?? local(overview?.keeperTips),
    },
    {
      label: t('Il reste peu de temps'),
      advice: t('Coupe un détour facultatif, rapproche la révélation et garde du temps pour les conséquences.'),
      example: overview?.steps.at(-1),
    },
    {
      label: t('Faire monter la peur'),
      advice: t('Reprends un détail familier de la scène, change une seule chose et laisse un silence. Respecte le signal de pause du groupe.'),
      example: scene?.readAloud[0],
    },
  ]
  return topics
}
