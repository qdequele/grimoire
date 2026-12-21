import { expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import type { Session } from '../../src/sessions/model'
import { table, uuid } from './table-fixture.ts'

async function remote() {
  const t = await table()
  const a = uuid(),
    b = uuid()
  const first = await t.claim(a)
  await t.claim(b, 1)
  await t.begin()
  const play = async (p_action: string, input: Record<string, unknown>, device?: string) => {
    const { data } = await (device ? t.anon : t.db)
      .rpc('play_together', {
        p_action,
        p_session: t.session,
        p_data: { op: uuid(), ...input } as Json,
        ...(device ? { p_code: t.code, p_device: device } : {}),
      })
      .throwOnError()
    return data as unknown as Session
  }
  const direct = async (action: string, values: Record<string, unknown> = {}) =>
    play('stage', {
      stageVersion: (await t.host()).stage!.revision,
      action,
      ...values,
    })
  return { ...t, a, b, first, play, direct }
}

test('displays redacted rooms and public cues, with independent revocation and no private hints', async () => {
  const { a, b, anon, host, seat, play, direct, first } = await remote()
  const shown = await direct('display')
  const display = () =>
    anon
      .rpc('watch_table', { p_display: shown.display! })
      .throwOnError()
      .then((x) => x.data)
  const before = await seat(b)
  await host('send', { recipient: first, kind: 'role', title: 'Private', body: 'private-message' })
  await play('journal', { version: 0, body: 'private-journal' }, a)
  expect((await seat(b)).cursor).toBe(before.cursor)
  expect(JSON.stringify(await host())).not.toContain('private-journal')
  await expect(play('stage', { action: 'silence' }, a)).rejects.toMatchObject({ message: 'keeper_only' })
  await direct('scene', { label: 'The platform', duration: 120, confirm: true })
  const map = {
    ground: ['...s..', '###dw.', '......'],
    secret: ['  x   ', '      ', 'xxxxxx'],
    labels: ['SECRET-WALL'],
    x: 1,
    y: 0,
    w: 4,
    h: 2,
  }
  const current = await direct('reveal', { map, confirm: true, title: 'The entrance', note: 'Facing west' })
  const zone = current.stage!.rooms[0]
  expect(zone.tiles).toEqual(['. #.', '##dw'])
  await direct('point', { room: zone.id, x: 1, y: 0 })
  await direct('music', { music: ['rain'], speaker: true })
  await direct('cue', { cue: 'door-slam' })
  const audience = await display()
  expect(audience).toMatchObject({
    stage: {
      scene: 'The platform',
      rooms: [zone],
      music: ['rain'],
      cue: 'door-slam',
      pointer: { room: zone.id, x: 1 },
    },
  })
  expect(JSON.stringify(audience)).not.toMatch(
    /SECRET-WALL|private-|ground|secret|nickname|skills|checks|grant|docs|agreement|journal/,
  )
  expect((await seat(b)).stage).toEqual((await seat(a)).stage)
  expect((await seat(uuid())).stage).toBeUndefined()
  await direct('silence')
  expect((await seat(b)).stage).toMatchObject({ music: [], cue: null })
  await host('revoke', { seat: first })
  await expect(play('journal', { version: 1, body: 'x' }, a)).rejects.toMatchObject({ message: 'seat_revoked' })
  await direct('disconnect')
  expect(await display()).toBeNull()
})

test('coedits hypotheses, resolves simultaneous edits and preserves moderation on the next evening', async () => {
  const { a, b, host, seat, play, session } = await remote()
  const create = {
    op: uuid(),
    kind: 'hypothesis',
    action: 'add',
    title: 'A rumour',
    note: 'The ferry',
    x: 10,
    y: 15,
  }
  await expect(play('board', { ...create, kind: 'fact' }, a)).rejects.toMatchObject({ message: 'keeper_only' })
  await play('board', create, a)
  const added = await play('board', create, a)
  expect(added.stage!.board).toHaveLength(1)
  const card = added.stage!.board[0]
  const edit = { ...card, action: 'edit', note: 'The train' }
  const attempts = await Promise.allSettled([play('board', edit, a), play('board', { ...edit, x: 42 }, b)])
  expect(attempts.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect(attempts.find((x) => x.status === 'rejected')?.reason.message).toBe('note_changed')
  const undo = await play('board', { action: 'undo', id: card.id, version: 2 }, a)
  expect(undo.stage!.board[0].note).toBe('The ferry')
  await play('board', { action: 'add', title: 'Station', kind: 'place', x: 50, y: 45, linked: card.id })
  await play('board', { action: 'hide', id: card.id, version: 3 })
  expect((await seat(b)).stage!.board).toMatchObject([{ title: 'Station', linked: null }])
  await host('end')
  const resumed = await host('open', { resume: session })
  expect(resumed.stage!.board).toMatchObject([{ title: 'Station', linked: null }])
  expect(resumed.display).toBeNull()
})

test('sends an approved prop to one device, never reveals the graph and rechecks authorization on each image fetch', async () => {
  const t = await table(async (db, owner) => {
    const story = uuid(),
      revision = uuid()
    const file = 'images/stub.png'
    const { error } = await db.storage
      .from('story-packs')
      .upload(
        `${owner}/${story}/${revision}/${file}`,
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        ),
        { contentType: 'image/png' },
      )
    if (error) throw error
    await db
      .from('stories')
      .insert({
        id: story,
        owner_id: owner,
        visibility: 'private',
        pack_revision: revision,
        pack_files: [file],
        content: {
          format: 'grimoire-story/1',
          meta: { id: 'visible', title: 'Train', lang: 'en' },
          acts: [{ id: 'one', title: 'One', scenes: [{ id: 'opening', title: 'Start' }] }],
          handouts: [{ id: 'prop', title: 'Train', image: file }],
          investigation: { clues: [{ id: 'key', text: 'GRAPH-SECRET' }] },
        },
      })
      .throwOnError()
    return story
  })
  const a = uuid(),
    b = uuid()
  const recipient = await t.claim(a)
  await t.claim(b, 1)
  await t.begin()
  const share = async (p_action: string, p_data: Record<string, unknown>) =>
    (
      await t.db
        .rpc('play_together', {
          p_session: t.session,
          p_action,
          p_data: { op: uuid(), recipient, title: 'Ticket', body: 'Platform 3', ...p_data } as Json,
        })
        .throwOnError()
    ).data as unknown as Session
  const audience = await share('discovery', { clue: 'key', action: 'found' })
  expect(audience.discoveries).toEqual({ key: 'found' })
  expect(JSON.stringify(await t.seat(a))).not.toMatch(/GRAPH-SECRET|discoveries/)
  expect((await share('discovery', { clue: 'key', action: 'share' })).discoveries).toEqual({ key: 'shared' })
  const result = await share('picture', { document: 'prop', alt: 'Blue ticket' })
  const card = result.cards![0].id
  expect((await t.seat(a)).pictures).toEqual({ [card]: 'Blue ticket' })
  expect(JSON.stringify(await t.seat(b))).not.toMatch(/Blue ticket|Platform 3|GRAPH-SECRET|stub.png/)
  expect((await t.anon.rpc('session_image', { p_card: card, p_actor: t.id })).error).toBeTruthy()
  const fetchImage = async (device: string) =>
    t.anon.functions.invoke('session-image', { body: { code: t.code, device, card, actor: t.id } })
  expect((await fetchImage(b)).error?.context.status).toBe(404)
  const response = await fetchImage(a)
  expect(response.error).toBeNull()
  expect(response.data.size).toBeGreaterThan(10)
  await t.host('revoke', { seat: recipient })
  expect((await fetchImage(a)).error?.context.status).toBe(404)

  // A new, redacted public version has its own attachment and discovery.
  const sent = await share('discovery', {
    clue: 'key', action: 'share', document: 'prop', alt: 'Redacted ticket',
    title: 'Extract', body: 'Platform 3 only', recipient: null, confirmGroup: true,
  })
  const original = sent.cards!.find((c) => c.title === 'Extract')!
  const kit = async () => (await t.db.rpc('fieldwork', { p_game: t.game.id }).throwOnError()).data as {
    shared: Array<{ title: string; body: string }>
  }
  expect((await kit()).shared).toEqual([{ title: 'Extract', body: 'Platform 3 only' }])
  await t.host('end')
  const resumed = await t.host('open', { resume: t.session })
  const copy = resumed.cards![0]
  expect(resumed.cards).toHaveLength(1)
  expect(copy.id).not.toBe(original.id)
  expect(resumed.discoveries).toEqual({ key: 'shared' })
  expect(resumed.pictures).toEqual({ [copy.id]: 'Redacted ticket' })
  const newcomer = uuid()
  const requested = await t.seat(newcomer, 'claim', {
    character: t.people[0].id, nickname: 'Newcomer',
  }, resumed.code)
  const approved = await t.host('approve', { session: resumed.id, seat: requested.me!.id })
  const image = async () => t.anon.functions.invoke('session-image', {
    body: { code: resumed.code, device: newcomer, card: copy.id, actor: t.id },
  })
  expect((await image()).data.size).toBeGreaterThan(10)
  const withdrawn = await t.host('withdraw', { session: resumed.id, revision: approved.revision, card: copy.id })
  expect(withdrawn.pictures).toEqual({})
  expect(withdrawn.discoveries).toEqual({ key: 'found' })
  expect((await image()).error?.context.status).toBe(404)
  expect((await kit()).shared).toEqual([])
})

test('keeps offline events after a conflict and accepts a reviewed batch at most once', async () => {
  const t = await table()
  const { db, game, stranger } = t
  const get = async () =>
    (await db.rpc('fieldwork', { p_game: game.id }).throwOnError()).data as { version: string; history: unknown[] }
  const before = await get()
  expect((await stranger.db.rpc('fieldwork', { p_game: game.id })).error?.message).toBe('missing_game')
  const events = ['roll', 'note'].map((kind, i) => ({
    kind,
    id: uuid(),
    at: new Date().toISOString(),
    body: ['d100 · 92', 'Private clue'][i],
  }))
  const send = (version: string, log = events) =>
    db.rpc('fieldwork', { p_game: game.id, p_action: 'import', p_data: { version, events: log } })
  await t.host('send', { kind: 'fact', title: 'Fact', body: 'Public clue', confirmGroup: true })
  expect((await send(before.version)).error?.message).toBe('game_changed')
  const reviewed = await get()
  expect(reviewed.history).toEqual([])
  expect((await send(reviewed.version)).error).toBeNull()
  expect((await send(reviewed.version)).error).toBeNull()
  expect((await get()).history).toMatchObject([{ body: 'd100 · 92' }, { body: 'Private clue' }])
  expect((await send(reviewed.version, [{ ...events[0], body: 'changed' }])).error?.message).toBe(
    'operation_changed',
  )
  expect(JSON.stringify(await t.seat(uuid()))).not.toContain('Private clue')
})

test('sends changes only to the authorized viewer and drops the former cursor on revocation', async () => {
  const { a, b, anon, code, first, host, direct } = await remote()
  type Update = {
    cursor: string
    versions: Record<string, string>
    retain: string[]
    same?: boolean
    view: Session
  }
  const read = async (device: string, last?: Update, display?: string) =>
    (
      await anon
        .rpc('session_updates', {
          p_identity: display ? { display } : { code, device },
          p_since: last ? { cursor: last.cursor, versions: last.versions } : {},
        })
        .throwOnError()
    ).data as unknown as Update
  const screen = (await direct('display')).display!
  const one = await read(a),
    two = await read(b),
    watch = await read('', undefined, screen)
  expect(one.view.sheet?.name).toBe('Alice')
  expect((await read(a, one)).same).toBe(true)
  await host('send', { recipient: first, kind: 'vision', title: 'Private', body: 'SECRET' })
  const delta = await read(a, one)
  expect(delta.retain).toContain('sheet')
  expect(delta.view).not.toHaveProperty('sheet')
  expect(delta.view.cards).toMatchObject([{ body: 'SECRET' }])
  expect((await read(b, two)).same).toBe(true)
  expect((await read('', watch, screen)).same).toBe(true)
  await host('revoke', { seat: first })
  await expect(read(a, delta)).rejects.toMatchObject({ message: 'seat_revoked' })
  await direct('disconnect')
  expect(await read('', watch, screen)).toBeNull()
})

test('limits a player pointer to an already revealed tile and leaves Keeper confirmations valid', async () => {
  const { a, b, seat, play, direct, first, host } = await remote()
  const map = { ground: ['...', '###'], x: 1, y: 0, w: 2, h: 1 }
  const stage = (await direct('reveal', { map, confirm: true, title: 'Window', note: 'Behind the desk' })).stage!
  const room = stage.rooms[0].id
  const point = { action: 'point', stageVersion: stage.revision, room, x: 1, y: 0, player: false, note: 'forged' }
  for (const input of [{ x: 2 }, { y: 1 }, { room: uuid() }, { x: null }]) {
    await expect(play('stage', { ...point, ...input }, a)).rejects.toMatchObject({ message: 'invalid_pointer' })
  }
  for (const action of ['reveal', 'reset', 'annotate', 'display', 'silence', 'disconnect', null]) {
    await expect(play('stage', { ...point, action }, a)).rejects.toMatchObject({ message: 'keeper_only' })
  }
  const after = (await play('stage', point, a)).stage!
  expect(after.pointer).toEqual({ room, x: 1, y: 0, player: true })
  expect(after.rooms).toEqual(stage.rooms)
  expect(after.revision).toBe(stage.revision)
  expect((await seat(b)).stage!.pointer).toEqual(after.pointer)
  await play('stage', { action: 'scene', stageVersion: stage.revision, label: 'Next', confirm: true })
  expect((await seat(b)).stage!.pointer).toBeNull()
  await host('revoke', { seat: first })
  await expect(play('stage', point, a)).rejects.toMatchObject({ message: 'seat_revoked' })
})
