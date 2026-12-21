import { expect, test } from 'vitest'
import { makeT } from '@/i18n/t'
import { storyToEngine, type StoryForEngine } from '@/play/legacy/adapter'
import { readStory } from '@/preparation/story'
import { lastTrain } from '@/writing/lastTrain'
import type { StoryRoll } from '@/tools/scenarios/stories'
import type { Seat } from './model'
import { checkDefaults, checkGoal, describeCheck } from './authored'

const t = makeT('en')
const seat: Seat = {
  id: 'seat',
  character: 'character',
  nickname: 'Player',
  status: 'paper',
  ready: true,
  name: 'Investigator',
  online: false,
  stats: { san: 53, pv: 11, pm: 13, chance: 60, version: 'v2' },
  skills: { listen: 67 },
}
const sheet = { name: seat.name, characteristics: { EDU: 70, DEX: 55 }, skills: { listen: 45 } }

test('a scene-level opposed check keeps the NPC and score private to the Keeper preview', () => {
  const story = readStory(lastTrain(t))!
  const roll: StoryRoll = {
    type: 'opposed',
    options: ['listen'],
    against: { npc: 'jeanne', skill: 'spot-hidden' },
    difficulty: 'hard',
    bonus: -1,
  }
  story.npcs[0].skills = { 'spot-hidden': 75 }
  story.acts[0].scenes[0].rolls.push({ ...roll, options: ['listen'] })
  const { AUTHORED, SCENARIO } = storyToEngine(story as unknown as StoryForEngine, (id) => id)
  const prompt = AUTHORED.find((r) => r.scene === 'office' && r.step === undefined)!
  expect(prompt.roll).toEqual(roll)
  expect(SCENARIO.acts![0].scenes[0].chips ?? []).toHaveLength(0)
  expect(describeCheck(t, prompt.roll, story)).toMatch(
    /Listen against Jeanne Ravel \(Spot Hidden\).*hard difficulty.*penalty die.*75/,
  )
  expect(checkDefaults(t, roll)).toMatchObject({ kind: 'opposed', label: 'Listen', difficulty: 2, net: -1 })
  expect(checkGoal(roll, seat, sheet)).toBe(67)
})

test('the preview uses the live sheet, alternate choices and derived base skills', () => {
  const group: StoryRoll = {
    type: 'group',
    options: ['spot-hidden', 'listen'],
    difficulty: 'extreme',
    bonus: 2,
  }
  expect(checkDefaults(t, group)).toMatchObject({ kind: 'group', difficulty: 5, net: 2 })
  expect(checkGoal(group, seat, sheet)).toBe(25)
  expect(checkGoal(group, seat, sheet, 'listen')).toBe(67)
  expect(checkGoal(group, seat, sheet, 'dodge')).toBe(27)
  expect(checkGoal(group, seat, sheet, 'language-own')).toBe(70)
  expect(checkGoal({ type: 'characteristic', options: ['EDU'] }, seat, sheet)).toBe(70)
  expect(checkGoal({ type: 'luck' }, seat)).toBe(60)
  expect(checkGoal({ type: 'san' }, seat)).toBe(53)
  expect(checkDefaults(t, { type: 'san', san: '0/2' })).toMatchObject({ cost: 2, manualLoss: false })
  for (const san of ['0/1D6', '1/4'])
    expect(checkDefaults(t, { type: 'san', san })).toMatchObject({ cost: 0, manualLoss: true })
})
