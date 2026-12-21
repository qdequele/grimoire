import { expect, test } from 'vitest'
import { makeT } from '@/i18n/t'
import { readStory } from '@/preparation/story'
import { lastTrain } from '@/writing/lastTrain'
import { offlineStory, sheetText, sharedText, keeperText, clueText } from './paper'
import type { Summary } from './kit'

const t = makeT('en')
const summary: Summary = {
  pinned: true,
  version: '1',
  edition: null,
  scene: 'office',
  notes: { 'scene:office': 'private annotation' },
  memo: 'private memo',
  shared: [{ title: 'Redacted ticket', body: 'Only the platform number.' }],
  party: [
    {
      name: 'Ada',
      occupation: 'Doctor',
      skills: { listen: 65 },
      characteristics: { EDU: 55 },
      points: { version: 'not-for-print', pv: 10, pm: 12, san: 50, chance: 55 },
      continuity: [{ id: 'secret', kind: 'bond', label: 'private bond' }],
    },
  ],
  history: [{ id: 'a', at: '2026-01-01', kind: 'note', body: 'private history' }],
}

test('public paper contains only the actual shared version and sheets contain only playable values', () => {
  const story = readStory(lastTrain(t))!
  story.handouts[0].text = 'Unredacted original'
  expect(sharedText(summary)).toBe('Redacted ticket\nOnly the platform number.')
  expect(sharedText({ ...summary, shared: [] })).toBe('')
  const sheet = sheetText(t, summary.party[0])
  expect(sheet).toContain('Listen · 65')
  expect(sheet).toContain('EDU 55')
  expect(sheet).toContain('SAN 50')
  expect(sheet).not.toMatch(/private|Redacted|not-for-print|secret|Unredacted/)
  const notes = keeperText(t, story, summary)
  expect(notes).toContain('private annotation')
  expect(notes).toContain('private bond')
  expect(notes).toContain('private memo')
  expect(notes).not.toContain('Only the platform number')
})

test('downloaded instructions keep checks with no custom label, branch destinations and graph hints', () => {
  const story = readStory(lastTrain(t))!
  const scene = story.acts[0].scenes[0]
  scene.rolls.push({ type: 'characteristic', options: ['DEX'], difficulty: 'hard', bonus: 1 })
  scene.flow[0].goto = ['platform']
  story.investigation!.clues[0].backup = 'Graph-specific backup'
  const copy = offlineStory(t, story).acts[0].scenes[0]
  expect(copy.instructions[0]).toMatch(/DEX.*hard difficulty.*bonus die/)
  expect(copy.flow[0].instruction).toContain('Spot Hidden')
  expect(copy.flow[0].goto).toEqual(['platform'])
  expect(copy.next).toContain('signal')
  expect(keeperText(t, story, summary)).toContain('→ ' + story.acts[0].scenes[1].title)
  expect(clueText(t, story)).toContain('Graph-specific backup')
})
