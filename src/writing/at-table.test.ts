import { expect, test } from 'vitest'
import { makeT } from '@/i18n/t'
import { storyToEngine, type StoryForEngine } from '@/play/legacy/adapter'
import { readStory } from '@/preparation/story'
import { helpTopics } from '@/games/guide'
import { leads, sceneRoutes } from './leads'
import { lastTrain } from './lastTrain'
import { inspect, openingScenes } from './graph'

const t = makeT('en')

test('R3 · authored difficulty, dice and group checks remain distinguishable in the live engine', () => {
  const book = lastTrain(t)
  const roll = book.acts[0].scenes[0].flow![0].roll!
  const render = () => JSON.stringify(storyToEngine(book as unknown as StoryForEngine, (id) => id))
  const regular = render()
  roll.difficulty = 'extreme'
  const extreme = render()
  roll.bonus = 2
  const bonus = render()
  roll.type = 'group'
  const group = render()
  const changed = { difficulty: regular !== extreme, bonus: extreme !== bonus, group: bonus !== group }
  expect(changed).toEqual({ difficulty: true, bonus: true, group: true })
})

test('R3 and R1 · an isolated scene is not the first suggested route after a failed clue', () => {
  const book = lastTrain(t)
  const scenes = book.acts.flatMap((a) => a.scenes)
  scenes[0].next = []
  const graph = book.investigation!
  delete graph.clues[0].backup
  const alternate = graph.clues.find((c) => c.id === 'witness')!
  alternate.backup = 'SYNTHETIC_ISOLATED_BACKUP'
  const reachable = [...openingScenes(scenes)]
  const issues = inspect(book, [], t).map((i) => i.target)
  const story = readStory(book)!
  const routes = sceneRoutes(story)
  const state = () => leads(graph, routes).find((c) => c.clue.id === alternate.id)?.status
  expect(state()).toBe('detached')
  expect(issues).toContain(alternate.scene)
  expect([...routes]).toEqual(reachable)
  const suggested = JSON.stringify(helpTopics(t, story, story.acts[0].scenes[0])).includes(alternate.backup)
  expect(reachable).toEqual(['office'])
  expect(suggested).toBe(false)
  scenes[0].flow![0].goto = [alternate.scene]
  const restored = readStory(book)!
  expect(sceneRoutes(restored).has(alternate.scene)).toBe(true)
  expect(JSON.stringify(helpTopics(t, restored, restored.acts[0].scenes[0]))).toContain(alternate.backup)
})
