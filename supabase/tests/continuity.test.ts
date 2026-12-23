import { expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import { table, uuid } from './table-fixture'

test('personal edits compare the displayed field, stale progress never resets SAN', async () => {
  const t = await table()
  const character = t.people[0].id
  const { data: link } = await t.db
    .from('table_links')
    .insert({ game_id: t.game.id, character_id: character })
    .select('token')
    .single()
    .throwOnError()
  const initial = { skills: {}, checks: [], hist: [] }
  await t.db
    .rpc('save_play_progress', { p_character: character, p_before: {}, p_progress: initial })
    .throwOnError()
  await t.db
    .rpc('save_keeper_points', {
      p_game: t.game.id,
      p_character: character,
      p_before: { san: 55 },
      p_patch: { san: 48 },
    })
    .throwOnError()
  const set = (p_expected: number) =>
    t.anon.rpc('companion_set_point', {
      p_token: link.token,
      p_character: character,
      p_field: 'san',
      p_value: 47,
      p_expected,
    })
  expect((await set(55)).error?.message).toBe('points_changed')
  await set(48).throwOnError()
  await t.db
    .rpc('save_play_progress', {
      p_character: character,
      p_before: initial,
      p_progress: { ...initial, hist: ['clue'], san: 55 },
    })
    .throwOnError()
  const { data } = await t.db.from('characters').select('data').eq('id', character).single().throwOnError()
  expect(data.data).toMatchObject({ progress: { san: 47, hist: ['clue'] } })
})

test('first progression keeps SAN already lost on a classic phone and carries existing checks', async () => {
  const t = await table()
  const character = t.people[0].id
  const { data: link } = await t.db
    .from('table_links')
    .insert({ game_id: t.game.id, character_id: character })
    .select('token')
    .single()
    .throwOnError()
  const result = await t.anon
    .rpc('companion_roll_san', {
      p_token: link.token,
      p_character: character,
      p_loss_ok: '3',
      p_loss_fail: '3',
    })
    .throwOnError()
  expect(result.data).toMatchObject({ effect: { from: 55, to: 52 } })
  await t.db
    .rpc('save_play_progress', {
      p_game: t.game.id,
      p_character: character,
      p_before: null,
      p_progress: { san: 55, checks: ['Listen'] },
    })
    .throwOnError()
  const stored = await t.db.from('characters').select('data').eq('id', character).single().throwOnError()
  expect(stored.data.data).toMatchObject({ progress: { san: 52, checks: ['Listen'] } })
  const second = t.people[1].id
  await t.db
    .rpc('save_play_progress', {
      p_game: t.game.id,
      p_character: second,
      p_before: null,
      p_progress: { checks: ['Listen'] },
    })
    .throwOnError()
  await t.db
    .rpc('save_keeper_points', {
      p_game: t.game.id,
      p_character: second,
      p_before: { checks: ['Listen'] },
      p_patch: { checks: ['Listen', 'Dodge'] },
    })
    .throwOnError()
  expect(
    (await t.db.from('game_points').select('checks').eq('character_id', second).single().throwOnError()).data
      .checks,
  ).toEqual(['Listen', 'Dodge'])
})

test('a late save from another tab is refused, and a retried save counts once', async () => {
  const { db, game } = await table()
  const state = (await db.from('games').select('state').eq('id', game.id).single().throwOnError()).data.state as Record<string, Json>
  const save = (playRevision: number, scene: string, p_op = uuid()) =>
    db.rpc('save_game_state', { p_game: game.id, p_state: { ...state, scene, playRevision }, p_removed: [], p_op })
  const first = uuid()
  expect((await save(0, 'one', first).throwOnError()).data).toBe(1)
  expect((await save(0, 'one', first).throwOnError()).data).toBe(1)
  expect((await save(0, 'two')).error?.message).toBe('game_changed')
  expect((await save(1, 'three').throwOnError()).data).toBe(2)
  expect((await db.from('games').select('state').eq('id', game.id).single().throwOnError()).data.state).toMatchObject({ scene: 'three' })
})
