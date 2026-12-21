import { expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import type { History, Review, Development } from '../../src/campaigns/model'
import { table, uuid } from './table-fixture.ts'

async function group() {
  const t = await table()
  const a = uuid()
  const seat = await t.claim(a)
  await t.begin()
  await t.host('send', { recipient: seat, kind: 'vision', title: 'Private', body: 'SECRET-VISION' })
  await t.host('send', { kind: 'fact', title: 'Police report', body: 'A public fact', confirmGroup: true })
  const done = await t.host('end', { memo: 'SECRET-MEMO' })
  const edit = async (p_action = 'get', input: Record<string, unknown> = {}) =>
    (
      await t.db
        .rpc('recap_review', {
          p_session: t.session,
          p_action,
          p_data: { op: uuid(), ...input } as Json,
        })
        .throwOnError()
    ).data as unknown as Review
  const id = uuid()
  const manage = async (p_action: string, input: Record<string, unknown> = {}) =>
    (
      await t.db
        .rpc('chronicle', {
          p_action,
          p_data: { op: uuid(), id, ...input } as Json,
        })
        .throwOnError()
    ).data as unknown as History
  return { ...t, done, edit, manage, campaign: id }
}

test('keeps Keeper and group text separate, freezes approved versions and revokes their links', async () => {
  const { edit, db, anon, session, stranger } = await group()
  const draft = await edit()
  expect(draft.private).toContain('SECRET-MEMO')
  expect(draft.private).toContain('SECRET-VISION')
  expect(draft.group).toBe('Police report\nA public fact')
  expect((await stranger.db.rpc('recap_review', { p_session: session })).error?.message).toBe('missing_session')
  const saved = await edit('save', { version: draft.version, private: 'SECRET-DRAFT', group: draft.group })
  await expect(edit('save', { version: 1, private: 'test', group: 'overwrite' })).rejects.toMatchObject({
    message: 'draft_changed',
  })
  const approved = await edit('approve', { version: saved.version, preview: saved.group, confirm: true })
  const edition = approved.editions[0].id
  const link = { edition, op: uuid(), days: 3 }
  await edit('link', link)
  const sent = await edit('link', link)
  expect(sent.editions[0].links).toHaveLength(1)
  const token = sent.editions[0].links[0].token
  const read = async () => (await anon.rpc('read_recap', { p_token: token }).throwOnError()).data
  await edit('save', { version: saved.version, private: 'SECRET-2', group: 'New draft' })
  expect(await read()).toMatchObject({ body: saved.group })
  expect(JSON.stringify(await read())).not.toMatch(/SECRET|hidden-creation|never-share|session|nickname|New draft/)
  expect((await db.rpc('read_recap', { p_token: uuid() })).data).toBeNull()
  await edit('revoke', { edition, token })
  expect(await read()).toBeNull()
})

test('links two evenings, replaces a group member and carries selected leads into a fresh preparation', async () => {
  const t = await group()
  const { db, manage, game, campaign, people, story, host, session, edit } = t
  let view = await manage('create', { title: 'Trains', name: 'Wednesdays' })
  expect(
    (await t.stranger.db.rpc('chronicle', { p_action: 'get', p_data: { id: campaign } })).error?.message,
  ).toBe('missing_campaign')
  const act = async (action: string, data: Record<string, unknown>) => {
    view = await manage(action, { version: view.campaigns[0].version, ...data })
  }
  await act('attach', { game: game.id, confirm: true })
  await act('join', { name: 'Reader', character: people[0].id })
  await act('replace', { member: view.members[0].id, name: 'Archivist', character: people[1].id })
  expect(view.members[0].archived?.name).toBe('Alice')
  expect(view.members[1].replaced).toBe(view.members[0].id)
  await act('thread', { kind: 'person', visibility: 'private', title: 'SECRET-THREAD', body: 'Hidden' })
  const approved = await edit('approve', { version: 1, confirm: true, preview: (await edit()).group })
  const next = await host('open', { resume: session })
  const live = await host('start', { revision: next.revision, session: next.id })
  await host('finish', { session: next.id, revision: live.revision })
  const { data: st } = await db.from('stories').select('updated_at').eq('id', story.id).single().throwOnError()
  const draft = {
    settings: { players: 1 },
    party: [people[1].id],
    notes: {},
    checked: [],
    storyUpdatedAt: st.updated_at,
  }
  await act('prepare', {
    threads: [view.threads[0].id],
    story: story.id,
    draft,
    recap: approved.editions[0].id,
    confirm: true,
    preview: approved.group,
  })
  expect(view.games[0].sessions).toHaveLength(2)
  const { data: prep } = await db
    .from('keeper_preparations')
    .select('*')
    .eq('id', view.target!)
    .single()
    .throwOnError()
  expect(JSON.stringify(prep.draft)).toContain('SECRET-THREAD')
  const { data: gameId } = await db
    .rpc('start_prepared_game', {
      p_id: prep.id,
      p_revision: prep.revision,
      p_story_updated_at: st.updated_at,
      p_pregens: {},
    })
    .throwOnError()
  const overview = await manage('get')
  expect(overview.games.find((g) => g.id === gameId)?.campaign).toBe(campaign)
  const { data } = await db
    .rpc('keeper_session', { p_game: gameId!, p_action: 'open', p_data: { op: uuid() } })
    .throwOnError()
  expect(JSON.stringify(data)).toContain('A public fact')
  expect(JSON.stringify(data)).not.toContain('SECRET-THREAD')
})

test('detects an intervening sheet edit, applies one change once and records a compensating correction', async () => {
  const { db, session, people } = await group()
  const character = people[0].id
  const read = async () =>
    (await db.from('characters').select('updated_at,data').eq('id', character).single().throwOnError()).data
  const apply = (d: Record<string, unknown>) =>
    db.rpc('chronicle', { p_action: 'develop', p_data: { session, character, op: uuid(), ...d } as Json })
  const first = await read()
  const input = { kind: 'san', updated: first.updated_at, label: 'SAN', value: 44, op: uuid() }
  await apply(input).throwOnError()
  await apply(input).throwOnError()
  await expect(apply({ ...input, op: uuid() }).throwOnError()).rejects.toMatchObject({ message: 'sheet_changed' })
  expect((await read()).data).toMatchObject({ progress: { san: 44 } })
  const history = async () =>
    (await db.rpc('session_development', { p_session: session }).throwOnError()).data as unknown as Development[]
  expect(await history()).toHaveLength(1)
  await apply({
    kind: 'correction',
    label: 'Correction',
    updated: (await read()).updated_at,
    reverses: (await history())[0].id,
  }).throwOnError()
  expect((await read()).data).toEqual(first.data)
  expect(await history()).toMatchObject([{ kind: 'correction' }, { kind: 'san', corrected: true }])
})

test('schedules in UTC, keeps names private and revokes meeting and reminder consent', async () => {
  const { db, anon, manage, campaign } = await group()
  await manage('create', { title: 'Trains', name: 'Wednesdays' })
  const op = uuid()
  const schedule = async (p_action: string, p_data: Record<string, unknown>) =>
    (
      await db
        .rpc('schedule_evening', {
          p_campaign: campaign,
          p_action,
          p_data: { op: uuid(), ...p_data } as Json,
        })
        .throwOnError()
    ).data as unknown as import('../../src/campaigns/calendar').Meeting[]
  const data = {
    label: 'Spring',
    minutes: 120,
    zone: 'Europe/Paris',
    options: ['2027-03-28T00:30:00Z', '2027-03-28T02:30:00Z'],
    op,
  }
  const [m] = await schedule('new', data)
  expect(await schedule('new', data)).toEqual([m])
  const player = uuid()
  const vote = async (p_action: string, p_device: string) =>
    (
      await anon
        .rpc('calendar_poll', {
          p_token: m.token!,
          p_device,
          p_action,
          p_data: { version: 1, choices: [m.options[0]], name: 'PRIVATE-NAME' },
        })
        .throwOnError()
    ).data
  await vote('vote', player)
  await vote('vote', player)
  const other = await vote('view', uuid())
  expect(other).toMatchObject({ counts: [1, 0] })
  expect(JSON.stringify(other)).not.toContain('PRIVATE-NAME')
  const [chosen] = await schedule('choose', { id: m.id, version: 1, chosen: m.options[0] })
  await expect(vote('vote', player)).rejects.toMatchObject({ message: 'meeting_changed' })
  const [enabled] = await schedule('reminders', { id: m.id, version: chosen.version, enabled: true })
  expect(enabled.reminders).toBe(true)
  const [cancelled] = await schedule('cancel', { id: m.id, version: enabled.version })
  expect(cancelled).toMatchObject({ cancelled: true, reminders: false })
  expect(await vote('withdraw', player)).toMatchObject({ counts: [0, 0] })
  await schedule('rotate', { id: m.id, version: cancelled.version })
  expect(await vote('view', player)).toBeNull()
})

test('keeps actionable wounds until recovery and carries skill values alone to the next phone', async () => {
  const { db, session, people, host, seat } = await group()
  const character = people[0].id
  const read = async () =>
    (await db.from('characters').select('updated_at,data').eq('id', character).single().throwOnError()).data
  async function apply(input: Record<string, unknown>) {
    const updated = (await read()).updated_at
    await db
      .rpc('chronicle', {
        p_action: 'develop',
        p_data: { session, character, updated, op: uuid(), ...input } as Json,
      })
      .throwOnError()
    return (await read()).data as unknown as import('../../src/characters/character').CharacterData
  }
  await expect(apply({ kind: 'skill', label: '__proto__', value: 1 })).rejects.toMatchObject({
    message: 'invalid_skill',
  })
  await apply({ kind: 'skill', label: 'Écouter', value: 72 })
  const injured = await apply({ kind: 'wound', label: 'PRIVATE-WOUND' })
  const wound = injured.continuity![0].id
  await apply({ kind: 'bond', label: 'PRIVATE-BOND' })
  await apply({ kind: 'possession', label: 'PRIVATE-SPOON' })
  const next = await host('open', { resume: session })
  const device = uuid()
  const request = await seat(device, 'claim', { nickname: 'Regular', character }, next.code!)
  const approved = await host('approve', { seat: request.me!.id, session: next.id, revision: next.revision })
  const phone = await seat(device, 'view', {}, next.code!)
  expect(approved.seats![0].improved).toEqual({ Écouter: 72 })
  expect(phone.sheet?.improved).toEqual({ Écouter: 72 })
  expect(JSON.stringify(phone)).not.toMatch(/PRIVATE|hist|continuity/)
  await expect(apply({ kind: 'recovery', wound: uuid() })).rejects.toMatchObject({ message: 'missing_wound' })
  const recovered = await apply({ kind: 'recovery', wound })
  expect(recovered.continuity).toMatchObject([{ kind: 'bond' }, { kind: 'possession' }])
  expect(recovered.progress).toMatchObject({ skills: { Écouter: 72 } })
})
