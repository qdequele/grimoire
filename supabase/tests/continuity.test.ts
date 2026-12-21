import { expect, test } from 'vitest'
import { table, uuid } from './table-fixture'
import type { Session } from '../../src/sessions/model'
import type { Json } from '../../src/lib/database.types'
import type { Book } from '../../src/writing/graph'

async function openAgain(t: Awaited<ReturnType<typeof table>>) {
  const end = await t.host('end')
  const s = await t.host('open', { resume: end.id })
  async function second(action = 'view', input: Record<string, Json> = {}) {
    const current = (await t.db.rpc('keeper_session', { p_game: t.game.id }).throwOnError())
      .data as unknown as Session
    return (
      await t.db
        .rpc('keeper_session', {
          p_game: t.game.id,
          p_action: action,
          p_data: {
            session: s.id,
            op: uuid(),
            revision: current.revision,
            closeKey: current.closeKey,
            ...input,
          },
        })
        .throwOnError()
    ).data
  }
  return { s, second }
}

test('a session charge uses the latest Keeper edit and neither replay nor a stale patch costs HP twice', async () => {
  const t = await table()
  const device = uuid()
  const seat = await t.claim(device)
  await t.begin()
  const args = { p_game: t.game.id, p_character: t.people[0].id, p_before: { pv: 11 }, p_patch: { pv: 10 } }
  expect((await t.stranger.db.rpc('save_keeper_points', args)).error?.message).toBe('not_in_game')
  const ask = await t.host('request', {
    targets: [{ seat, goal: 20 }],
    kind: 'single',
    label: 'Bridge',
    net: 0,
    difficulty: 1,
    audience: 'seat',
    consequence: 'pv',
    cost: 3,
  })
  await t.db.rpc('save_keeper_points', args).throwOnError()
  const roll = { check: ask.checks![0].id, result: 95, op: uuid() }
  const charged = await t.seat(device, 'roll', roll)
  expect(charged.checks![0].answer?.effect).toMatchObject({ from: 10, to: 7 })
  expect((await t.seat(device, 'roll', roll)).sheet?.stats.pv).toBe(7)
  expect((await t.db.rpc('save_keeper_points', args)).error?.message).toBe('points_changed')
  await t.db.rpc('save_keeper_points', { ...args, p_before: { pm: 10 }, p_patch: { pm: 8 } }).throwOnError()
  expect((await t.seat(device)).sheet?.stats).toMatchObject({ pv: 7, pm: 8 })
})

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

test('a first recovery keeps existing skill checks and does not invent an earlier live row', async () => {
  const t = await table()
  const character = t.people[0].id
  await t.db
    .rpc('save_play_progress', {
      p_game: t.game.id,
      p_character: character,
      p_before: null,
      p_progress: { checks: ['Listen'] },
    })
    .throwOnError()
  await t.claim(uuid())
  await t.begin()
  await t.host('end')
  const { data: sheet } = await t.db
    .from('characters')
    .select('updated_at')
    .eq('id', character)
    .single()
    .throwOnError()
  const live = () =>
    t.db
      .from('game_points')
      .select('san,checks')
      .eq('game_id', t.game.id)
      .eq('character_id', character)
      .maybeSingle()
      .throwOnError()
  expect((await live()).data).toBeNull()
  await t.db
    .rpc('chronicle', {
      p_action: 'develop',
      p_data: {
        session: t.session,
        character,
        updated: sheet.updated_at,
        pointsVersion: 'sheet',
        op: uuid(),
        kind: 'san',
        value: 60,
        label: 'Recovery',
      },
    })
    .throwOnError()
  expect((await live()).data).toEqual({ san: 60, checks: ['Listen'] })
})

test('R2 and R5 · compare an approved sanity recovery with the next evening on the same game', async () => {
  const t = await table()
  const device = uuid(),
    id = t.people[0].id,
    who = await t.claim(device)
  await t.begin()
  const asked = await t.host('request', {
    targets: [{ seat: who, goal: 55 }],
    kind: 'san',
    label: 'Station',
    net: 0,
    difficulty: 1,
    audience: 'seat',
    consequence: 'san',
    cost: 2,
  })
  const after = await t.seat(device, 'roll', { check: asked.checks![0].id, result: 90 })
  expect(after.sheet?.stats.san).toBe(53)
  await t.host('end')
  const read = async () =>
    (await t.db.from('characters').select('updated_at,data').eq('id', id).single().throwOnError()).data
  const data = await read()
  await t.db
    .rpc('chronicle', {
      p_action: 'develop',
      p_data: {
        session: t.session,
        character: id,
        updated: data.updated_at,
        op: uuid(),
        kind: 'san',
        value: 60,
        label: 'Recovery',
      },
    })
    .throwOnError()
  const sheet = await read()
  const next = await t.host('open', { resume: t.session })
  const request = await t.seat(device, 'claim', { nickname: 'Returning', character: id }, next.code!)
  const approved = await t.host('approve', {
    seat: request.me!.id,
    session: next.id,
    revision: next.revision,
  })
  const phone = await t.seat(device, 'view', {}, next.code!)
  expect((sheet.data as { progress: { san: number } }).progress.san).toBe(60)
  expect(approved.seats![0].stats.san).toBe(60)
  expect(phone.sheet?.stats.san).toBe(60)
  await t.host('start', { session: next.id, revision: approved.revision })
  const check = await t.host('request', {
    session: next.id,
    targets: [{ seat: request.me!.id, goal: approved.seats![0].stats.san }],
    kind: 'san',
    label: 'Station',
    net: 0,
    difficulty: 1,
    audience: 'seat',
    consequence: 'san',
    cost: 1,
  })
  const result = await t.seat(device, 'roll', { check: check.checks![0].id, result: 57 }, next.code!)
  expect(result.checks![0].answer?.passed).toBe(true)
  expect(result.sheet?.stats.san).toBe(60)
  const past = (await t.db.rpc('recap_review', { p_session: t.session }).throwOnError()).data
  expect(past).toMatchObject({ checkpoint: { seats: [{ stats: { san: 53 } }] } })
})

test('recovery checks the live version, can be retried, and a correction restores the real checkpoint', async () => {
  const t = await table()
  const character = t.people[0].id
  const get = async () =>
    (
      await t.db
        .from('game_points')
        .select('updated_at,san,pv,pm,chance')
        .eq('game_id', t.game.id)
        .eq('character_id', character)
        .single()
        .throwOnError()
    ).data
  const sheet = async () =>
    (await t.db.from('characters').select('updated_at').eq('id', character).single().throwOnError()).data
  const action = (data: Record<string, Json>) =>
    t.db.rpc('chronicle', {
      p_action: 'develop',
      p_data: { session: t.session, character, op: uuid(), ...data },
    })
  await t.claim(uuid())
  await t.begin()
  await t.db
    .from('game_points')
    .insert({
      game_id: t.game.id,
      character_id: character,
      san: 49,
      pv: 9,
      pm: 5,
      chance: 20,
      source: 'keeper',
    })
    .throwOnError()
  await t.host('end')
  const baseline = await get()
  const update = {
    kind: 'san',
    updated: (await sheet()).updated_at,
    value: 58,
    label: 'Recovery',
    op: uuid(),
  }
  await t.db.from('game_points').update({ pv: 8 }).eq('game_id', t.game.id).throwOnError()
  expect((await action({ ...update, pointsVersion: baseline.updated_at })).error?.message).toBe(
    'points_changed',
  )
  expect((await sheet()).updated_at).toBe(update.updated)
  const reviewed = { ...update, pointsVersion: (await get()).updated_at }
  await action(reviewed).throwOnError()
  const once = await get()
  await action(reviewed).throwOnError()
  expect(await get()).toEqual(once)
  expect(once).toMatchObject({ san: 58, pv: 8, pm: 5, chance: 20 })
  const history = (await t.db.rpc('session_development', { p_session: t.session }).throwOnError()).data as {
    id: string
  }[]
  await action({
    kind: 'correction',
    reverses: history[0].id,
    label: 'Correction',
    updated: (await sheet()).updated_at,
  }).throwOnError()
  expect(await get()).toMatchObject({ san: 49, pv: 8, pm: 5, chance: 20 })
  const restored = await t.db.from('characters').select('data').eq('id', character).single().throwOnError()
  expect(restored.data.data).toMatchObject({ san: 55, progress: { san: 49 } })
  await t.host('open', { resume: t.session })
  expect((await action({ ...update, op: uuid(), updated: (await sheet()).updated_at })).error?.message).toBe(
    'later_session',
  )
})

test('R2 and R4 · withdrawing carried evidence should also remove its linked board item and recap text', async () => {
  const t = await table()
  await t.claim(uuid())
  await t.begin()
  const a = await t.host('send', {
    kind: 'evidence',
    title: 'Ticket',
    body: 'Public test fact',
    confirmGroup: true,
  })
  const card = a.cards![0]
  await t.db
    .rpc('play_together', {
      p_session: t.session,
      p_action: 'board',
      p_data: {
        op: uuid(),
        action: 'add',
        kind: 'evidence',
        source: card.id,
        title: card.title,
        note: card.body,
        x: 10,
        y: 15,
      },
    })
    .throwOnError()
  await t.db
    .rpc('play_together', {
      p_session: t.session,
      p_action: 'board',
      p_data: {
        op: uuid(),
        action: 'add',
        kind: 'place',
        title: 'Bridge',
        note: 'Still visible',
        x: 21,
        y: 80,
      },
    })
    .throwOnError()
  const { s, second } = await openAgain(t)
  expect(s.stage?.board).toHaveLength(2)
  expect(s.cards![0].id).not.toBe(card.id)
  const device = uuid()
  const request = await t.seat(device, 'claim', { nickname: 'Newcomer', character: t.people[0].id }, s.code!)
  await second('approve', { seat: request.me!.id })
  await second('start')
  const current = (await second()) as unknown as Session
  const screen = (
    await t.db
      .rpc('play_together', {
        p_session: s.id,
        p_action: 'stage',
        p_data: { op: uuid(), action: 'display', stageVersion: current.stage!.revision },
      })
      .throwOnError()
  ).data as unknown as Session
  const display = async () =>
    (await t.anon.rpc('watch_table', { p_display: screen.display! }).throwOnError()).data
  expect(JSON.stringify(await display())).toContain(card.body)
  await second('withdraw', { card: s.cards![0].id })
  const shown = JSON.stringify(await display())
  expect(shown).not.toContain(card.body)
  expect(shown).toContain('Still visible')
  const player = await t.seat(device, 'view', {}, s.code!)
  await second('end')
  const recap = (await t.db.rpc('recap_review', { p_session: s.id }).throwOnError()).data as { group: string }
  expect(player.cards).toEqual([])
  expect(player.stage?.board).toMatchObject([{ title: 'Bridge' }])
  expect(JSON.stringify(player)).not.toContain(card.body)
  expect(recap.group).not.toContain(card.body)
  expect(recap.group).toContain('Still visible')
})

test('R2 · an unassigned table link should become shared-only after private seats start', async () => {
  const t = await table()
  const device = uuid()
  await t.claim(device)
  await t.begin()
  const { data: link } = await t.db
    .from('table_links')
    .insert({ game_id: t.game.id })
    .select('token')
    .single()
    .throwOnError()
  const before = await t.seat(device)
  const { error } = await t.anon.rpc('companion_set_point', {
    p_token: link.token,
    p_character: t.people[0].id,
    p_field: 'pv',
    p_value: 7,
    p_expected: 11,
  })
  const after = await t.seat(device)
  expect(error?.message).toBe('not_in_game')
  expect(after.sheet?.stats.pv).toBe(before.sheet?.stats.pv)
})

test('approval retires a previous grant and it never reactivates on revocation', async () => {
  const t = await table()
  const grant = { game_id: t.game.id, character_id: t.people[0].id }
  const issue = () => t.db.from('table_links').insert(grant).select('token').single()
  const { data: link } = await issue().throwOnError()
  const read = () => t.anon.rpc('companion_open', { p_token: link.token })
  expect((await read()).error).toBeNull()
  const seat = await t.claim(uuid())
  expect((await read()).error?.message).toBe('link_invalid')
  expect((await issue()).error?.message).toBe('seat_taken')
  await t.host('revoke', { seat })
  expect((await read()).error?.message).toBe('link_invalid')
  const fresh = await issue().throwOnError()
  expect(fresh.data.token).not.toBe(link.token)
  await t.host('paper', { character: t.people[0].id })
  expect((await t.anon.rpc('companion_open', { p_token: fresh.data.token })).error?.message).toBe(
    'link_invalid',
  )
})

test('R2 and R5 · a personal link should return just its own investigator and should exclude other campaign information', async () => {
  const t = await table()
  const device = uuid()
  const seatId = await t.claim(device, 1)
  await t.begin()
  const secret = 'SYNTHETIC_KEEPER_BOND'
  await t.host('send', { kind: 'whisper', title: 'Private', body: 'SYNTHETIC_WHISPER', recipient: seatId })
  const { data: link } = await t.db
    .from('table_links')
    .insert({ game_id: t.game.id, character_id: t.people[0].id })
    .select('token')
    .single()
    .throwOnError()
  await t.db
    .from('character_notes')
    .insert({ character_id: t.people[1].id, body: 'SYNTHETIC_LEGACY_NOTE' })
    .throwOnError()
  await t.host('end')
  const info = (
    await t.db.from('characters').select('updated_at').eq('id', t.people[1].id).single().throwOnError()
  ).data
  await t.db
    .rpc('chronicle', {
      p_action: 'develop',
      p_data: {
        session: t.session,
        character: t.people[1].id,
        updated: info.updated_at,
        op: uuid(),
        kind: 'bond',
        label: secret,
      },
    })
    .throwOnError()
  const p = (await t.anon.rpc('companion_open', { p_token: link.token }).throwOnError()).data as {
    party: unknown[]
  }
  const body = JSON.stringify(p)
  expect(body.includes('SYNTHETIC_WHISPER')).toBe(false)
  expect.soft(body.includes(secret)).toBe(false)
  expect.soft(body.includes('SYNTHETIC_LEGACY_NOTE')).toBe(false)
  expect(p.party).toHaveLength(1)
})

test('R4 · a delayed game save cannot silently revert a scene adopted from offline play', async () => {
  const t = await table()
  const { db, game, story } = t
  const pack = (await db.from('stories').select('content').eq('id', story.id).single().throwOnError()).data
    .content as unknown as Book
  const scenes = pack.acts.flatMap((act) => act.scenes)
  expect(scenes.length).toBeGreaterThan(1)
  const [first, second] = scenes.map((scene) => scene.id)
  const old = (await db.from('games').select('state').eq('id', game.id).single().throwOnError()).data
    .state as Record<string, Json>
  const snapshot = { ...old, scene: first, legacy: { scen: { [pack.meta.id]: { scene: first } } } }
  const firstOp = uuid()
  const save = (playRevision = 0, p_op = uuid()) =>
    db.rpc('save_game_state', {
      p_game: game.id,
      p_state: { ...snapshot, playRevision },
      p_removed: [],
      p_op,
    })
  expect((await save(0, firstOp).throwOnError()).data).toBe(1)
  expect((await save(0, firstOp).throwOnError()).data).toBe(1)
  expect((await save()).error?.message).toBe('game_changed')
  const read = async () =>
    (await db.rpc('fieldwork', { p_game: game.id }).throwOnError()).data as {
      scene: string
      version: string
      history: unknown[]
    }
  const base = await read()
  expect(base.scene).toBe(first)
  const event = { id: uuid(), kind: 'scene', body: second, at: new Date().toISOString() }
  await db
    .rpc('fieldwork', {
      p_game: game.id,
      p_action: 'import',
      p_data: { version: base.version, events: [event], adopt: true },
    })
    .throwOnError()
  const adopted = await read()
  expect(adopted.scene).toBe(second)
  const late = await save(1)
  expect((await save(0, firstOp)).error?.message).toBe('game_changed')
  const result = await read()
  expect(late.error?.message).toBe('game_changed')
  expect(result.history).toHaveLength(1)
  expect(result.scene).toBe(second)
})
