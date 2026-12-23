import { expect, test } from 'vitest'
import { makeT } from '@/i18n/t'
import { storyToEngine, type StoryForEngine } from '@/play/legacy/adapter'
import { readStory } from '@/preparation/story'
import { lastTrain } from '@/writing/lastTrain'
import type { StoryRoll } from '@/tools/scenarios/stories'
import { describeCheck, presetOf, targetOf } from './authored'

const t = makeT('en')
const sheet = {
  name: 'Investigator', characteristics: { EDU: 70, DEX: 55 }, skills: { listen: 45 },
  progress: { skills: { 'Écouter': 67 } },
}

test('an opposed roll keeps the NPC and its score in the keeper’s own button', () => {
  const story = readStory(lastTrain(t))!
  const roll: StoryRoll = { type: 'opposed', options: ['listen'], against: { npc: 'jeanne', skill: 'spot-hidden' }, difficulty: 'hard', bonus: -1 }
  story.npcs[0].skills = { 'spot-hidden': 75 }
  story.acts[0].scenes[0].rolls.push({ ...roll, options: ['listen'] })
  const { AUTHORED } = storyToEngine(story as unknown as StoryForEngine, (id) => id)
  const prompt = AUTHORED.find((r) => r.scene === 'office' && r.step === undefined)!
  expect(describeCheck(t, prompt.roll, story)).toMatch(/Listen against Jeanne Ravel \(Spot Hidden\).*hard difficulty.*penalty die.*75/)
  expect(presetOf(roll)).toEqual({ subjects: ['skill:listen'], difficulty: 2, net: -1, lossOk: '0', lossFail: '1D6', group: false })
})

test('a scene’s roll fills the request form', () => {
  expect(presetOf({ type: 'group', options: ['spot-hidden', 'listen'], difficulty: 'extreme', bonus: 5 }))
    .toMatchObject({ subjects: ['skill:spot-hidden', 'skill:listen'], difficulty: 5, net: 2, group: true })
  expect(presetOf({ type: 'san', san: '1/1D8' })).toMatchObject({ subjects: ['san'], lossOk: '1', lossFail: '1D8' })
  // A loss the server can't roll falls back to the usual one, for the keeper to correct.
  expect(presetOf({ type: 'san', san: 'a lot' })).toMatchObject({ lossOk: '0', lossFail: '1D6' })
  expect(presetOf({ type: 'characteristic', options: ['EDU', 'nonsense'] }).subjects).toEqual(['char:EDU'])
  expect(presetOf({ type: 'skill', options: ['not-a-skill'] }).subjects).toEqual([])
})

test('the target is the improved value, else the sheet’s, else the skill’s base', () => {
  expect(targetOf(sheet, 'skill:listen')).toBe(67)
  expect(targetOf(sheet, 'skill:spot-hidden')).toBe(25)
  expect(targetOf(sheet, 'skill:dodge')).toBe(27)
  expect(targetOf(sheet, 'skill:language-own')).toBe(70)
  expect(targetOf(sheet, 'char:EDU')).toBe(70)
  // Rolled against the live value on the server.
  expect(targetOf(sheet, 'san')).toBe(0)
})
