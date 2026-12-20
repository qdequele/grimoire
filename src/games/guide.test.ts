import { describe, expect, it } from 'vitest'
import { makeT } from '@/i18n/t'
import { readStory } from '@/preparation/story'
import { buildIndex, categories, helpTopics, normalize, search, type Category } from './guide'

const fr = makeT('fr')
const story = readStory({
  meta: { title: 'Une nuit' },
  acts: [{ id: 'case', title: 'Un', scenes: [
    { id: 'town', title: 'Les rues', lead: 'Hélène y habite.' },
    { id: 'hall', title: 'La salle', npcs: ['helene'], handouts: ['paper'], ambience: ['rain'],
      readAloud: ['Une bougie bleue.'], flow: [{ title: 'Examiner', failure: 'Un bruit vous trahit.' }] },
  ] }],
  npcs: [{ id: 'helene', name: 'Hélène', role: 'Témoin', personality: 'Hésitante' }],
  handouts: [{ id: 'paper', title: 'La lettre', text: 'Des fleurs pour {{npc:helene}}.' }],
  overview: {
    secret: 'Le mystère', mustNotMiss: ['[[town]]', 'Le **diamant** dans [[hall]]'],
    ifStuck: ['Une question', 'Écouter {{npc:helene}}'],
  },
})!
const scene = story.acts[0].scenes[1]
const index = buildIndex(fr, {
  story, scene, party: [{ id: 'a', name: 'Ella', player: 'Noémie' }],
  items: [{ storyId: 's', itemId: 'salt', card: { kind: 'occult', name: 'Sel noir' } }],
  notes: { general: 'Nouvelle idée', 'scene:town': 'Une vieille idée' },
})

describe('private live guide', () => {
  it('finds localized names and rich references in every category', () => {
    const examples: Record<Category, string> = {
      npc: 'helene temoin', scene: 'bruit', clue: 'salle diamant', sound: 'pluie',
      item: 'sel noir', investigator: 'noemie', handout: 'helene fleurs', note: 'nouvelle idee', rule: 'sante mentale',
    }
    for (const [kind, query] of Object.entries(examples)) {
      expect(search(index, query, kind as Category)[0]?.kind, kind).toBe(kind)
    }
    expect(Object.keys(categories(fr)).sort()).toEqual(Object.keys(examples).sort())
    expect(normalize("L’Œil  d'Éloïse")).toBe('l oeil d eloise')
    expect(search(index, 'impossible-match')).toEqual([])
    expect(search(index, 'helene')[0].kind).toBe('npc')
  })

  it('prioritizes the active scene, its cues and relevant notes when browsing', () => {
    expect(search(index, '', 'scene')[0].id).toBe('hall')
    expect(search(index, '', 'sound')[0].id).toBe('rain')
    expect(search(index, '', 'note')[0].id).toBe('general')
    expect(search(index, '', 'clue')[0].lines[0]).toContain('diamant')
  })

  it('uses the story’s nearby witnesses, clues and fallback leads and handles a bare pack', () => {
    const help = helpTopics(fr, story, scene)
    expect(help[0].example).toContain('{{npc:helene}}')
    expect(help[1].example).toContain('diamant')
    expect(help[3].example).toContain('Hésitante')
    const bare = readStory({ meta: {} })!
    const en = makeT('en')
    expect(helpTopics(en, bare).every((item) => !!item.advice)).toBe(true)
    const other = buildIndex(en, { story: bare, party: [], items: [] })
    expect(search(other, 'Sanity', 'rule')[0].title).toContain('Sanity')
    expect(search(other, 'idea', 'note')).toEqual([])
  })
})
