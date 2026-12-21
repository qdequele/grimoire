import { expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import { catalog, configure, moderator, submission } from './community-fixture.ts'
import { table, uuid } from './table-fixture.ts'
import type { History } from '../../src/campaigns/model'

async function played(t: Awaited<ReturnType<typeof table>>, id: string) {
  const result = await t.db.rpc('chronicle', { p_action: 'get' }).throwOnError()
  const game = (result.data as unknown as History).games.find((g) => g.id === t.game.id)!
  const card = (await catalog(t.db)).publications.find((r) => r.id === id)!
  return { history: game.played, catalog: card.played }
}

async function original() {
  await configure(true)
  const author = await submission()
  const { db, data } = author
  const { proof } = await catalog(db, 'preview', data)
  const { mine } = await catalog(db, 'submit', { ...data, proof, rights: true, privacy: true })
  const id = mine[0].id
  await catalog(moderator, 'approve', { id, reason: 'Original text and rights reviewed.' })
  await catalog(db, 'publish', { id })
  const t = await table(async (reader) => (await catalog(reader, 'copy', { id })).target)
  return { id, t, author }
}
test('An open lobby with no participants has not played the scenario yet', async () => {
  const { id, t } = await original()
  expect((await t.host()).phase).toBe('lobby')
  expect(await played(t, id)).toEqual({ history: false, catalog: false })
})
test('A guest who joined after the lobby and played a real roll can leave feedback', async () => {
  const { t, id } = await original()
  const guest = uuid(),
    early = uuid()
  await t.claim(early, 1)
  await t.seat(early, 'ready', { ready: true })
  await t.begin()
  const seat = await t.claim(guest)
  const asked = await t.host('request', {
    targets: [{ seat, goal: 55 }],
    kind: 'single',
    label: 'Station',
    net: 0,
    difficulty: 1,
    audience: 'table',
    consequence: 'san',
    cost: 0,
  })
  const result = await t.seat(guest, 'roll', { check: asked.checks![0].id, result: 45 })
  await t.host('end')
  const self = async (d: string) =>
    (await t.anon.rpc('played_review', { p_code: t.code, p_device: d, p_action: 'get' }).throwOnError()).data
  const late = await self(guest),
    first = await self(early)
  expect(result.checks![0].answer?.result).toBe(45)
  expect(first).toMatchObject({ state: 'new' })
  expect(late).toMatchObject({ state: 'new' })
  expect(await played(t, id)).toEqual({ history: true, catalog: true })
})
test('A ready but otherwise empty evening should not count as a verified play', async () => {
  const { t, id } = await original()
  const device = uuid()
  await t.claim(device)
  await t.seat(device, 'ready', { ready: true })
  await t.begin()
  const ended = await t.host('end')
  const guest = await t.anon
    .rpc('played_review', { p_code: t.code, p_device: device, p_action: 'get' })
    .throwOnError()
  expect(ended.phase).toBe('ended')
  expect(await played(t, id)).toEqual({ history: false, catalog: false })
  expect(guest.data).toBeNull()
})

test('attendance must be for this evening and review edits require new consent and moderation', async () => {
  const { t, id } = await original()
  const device = uuid()
  const seat = await t.claim(device)
  await t.begin()
  await expect(t.host('end', { attended: [uuid()] })).rejects.toMatchObject({ message: 'invalid_attendance' })
  expect(await played(t, id)).toEqual({ history: false, catalog: false })
  await t.host('end', { attended: [seat] })
  expect(await played(t, id)).toEqual({ history: true, catalog: true })
  const browser = uuid()
  const review = async (p_action = 'get', input: Record<string, unknown> = {}, code = t.code, key = device) =>
    (
      await t.anon
        .rpc('played_review', {
          p_code: code,
          p_device: key,
          p_action,
          p_data: { browser, ...input } as Json,
        })
        .throwOnError()
    ).data
  const body = 'An unusual opening with room to explore.'
  const submitted = await review('send', { body, confirm: true, spoiler: false })
  expect(submitted).toMatchObject({ state: 'submitted', version: 1, body })
  const queued = (await catalog(moderator)).queue!.reviews.find((r) => r.listing === id)!
  const approve = (version: number) => catalog(moderator, 'allow-review', { id, review: queued.id, version })
  await approve(queued.version)
  const publicCopy = async () => (await catalog(t.db)).publications.find((p) => p.id === id)!.reviews
  expect(await publicCopy()).toMatchObject([{ body }])
  const edit = {
    op: uuid(),
    version: 1,
    body: 'I loved the last stop and the final discovery.',
    spoiler: true,
    confirm: true,
  }
  await expect(review('edit', { ...edit, confirm: false })).rejects.toMatchObject({
    message: 'invalid_review',
  })
  await expect(
    review('edit', { ...edit, body: 'My profile at https://example.test/' }),
  ).rejects.toMatchObject({ message: 'invalid_review' })
  expect(await review('edit', edit)).toMatchObject({ state: 'submitted', version: 2, body: edit.body })
  expect(await review('edit', edit)).toMatchObject({ version: 2 })
  expect(await publicCopy()).toEqual([])
  await expect(approve(1)).rejects.toMatchObject({ message: 'missing_review' })
  await expect(review('edit', { ...edit, op: uuid() })).rejects.toMatchObject({ message: 'review_changed' })
  await approve(2)
  expect(await publicCopy()).toMatchObject([{ body: null }])
  expect(await review()).toMatchObject({ body: edit.body, spoiler: true, version: 2, state: 'visible' })

  // A new invitation issues a fresh seat token. A returning browser changing
  // characters must not get a second review or control over the original.
  const second = await t.host('open', { resume: t.session })
  const other = uuid()
  const request = await t.seat(
    other,
    'claim',
    { nickname: 'New role', character: t.people[1].id },
    second.code,
  )
  const next = await t.host('approve', {
    session: second.id,
    revision: second.revision,
    seat: request.me!.id,
  })
  const live = await t.host('start', { session: second.id, revision: next.revision })
  await t.host('finish', { session: second.id, revision: live.revision, attended: [request.me!.id] })
  expect(await review('send', { body, confirm: true }, second.code!, other)).toBeNull()
  expect(await review('withdraw', {}, second.code!, other)).toBeNull()
  expect(await review('withdraw')).toEqual({ state: 'withdrawn' })
  expect(await publicCopy()).toEqual([])
  await expect(review('edit', edit)).rejects.toMatchObject({ message: 'unavailable_action' })
})

test('checking in after a shared clue does not grant credit for earlier play', async () => {
  const { t, id } = await original()
  const early = uuid(),
    late = uuid()
  await t.claim(early)
  await t.seat(early, 'ready', { ready: true })
  await t.begin()
  await t.host('send', {
    kind: 'fact',
    title: 'Arrival',
    body: 'The clock begins to chime.',
    confirmGroup: true,
  })
  expect(await played(t, id)).toEqual({ history: true, catalog: true })
  await t.claim(late, 1)
  await t.seat(late, 'ready', { ready: true })
  await t.host('end')
  const get = async (p_device: string) =>
    (await t.anon.rpc('played_review', { p_code: t.code, p_device }).throwOnError()).data
  expect(await get(early)).toMatchObject({ state: 'new' })
  expect(await get(late)).toBeNull()
})

test('a paper-only group can confirm play without an account or a roll', async () => {
  const { t, id } = await original()
  const assigned = await t.host('paper', { character: t.people[0].id })
  const seat = assigned.seats!.find((a) => a.status === 'paper')!
  await t.begin()
  expect(await played(t, id)).toEqual({ history: false, catalog: false })
  await t.host('finish', { attended: [seat.id] })
  expect(await played(t, id)).toEqual({ history: true, catalog: true })
})

test('a revised publication starts unplayed and gets independent feedback rights', async () => {
  const { t, id, author } = await original()
  const device = uuid()
  const attend = async (group: typeof t) => {
    const seat = await group.claim(device)
    await group.begin()
    await group.host('end', { attended: [seat] })
    const response = await group.anon
      .rpc('played_review', {
        p_code: group.code,
        p_device: device,
        p_action: 'send',
        p_data: { body: 'The map was helpful.', confirm: true },
      })
      .throwOnError()
    expect(response.data).toMatchObject({ state: 'submitted', version: 1 })
  }
  await attend(t)
  const { db, data, current, body, run, publish } = author
  const revised = await publish(
    await run('save', {
      version: current.version,
      body: {
        ...body,
        meta: { ...body.meta, title: 'Night Train, second edition' },
      },
    }),
  )
  const changes = { ...data, edition: revised.current.editions[0].id }
  const { proof } = await catalog(db, 'preview', changes)
  const submitted = await catalog(db, 'submit', { ...changes, proof, rights: true, privacy: true })
  const next = submitted.mine.find((r) => r.id !== id)!.id
  await catalog(moderator, 'approve', { id: next, reason: 'Revised edition reviewed.' })
  await catalog(db, 'publish', { id: next })
  await catalog(t.db, 'copy', { id: next })
  expect((await played(t, id)).catalog).toBe(true)
  expect((await played(t, next)).catalog).toBe(false)
  const second = await table(async (reader) => (await catalog(reader, 'copy', { id: next })).target)
  await attend(second)
  expect((await played(second, next)).catalog).toBe(true)
  expect((await played(second, id)).catalog).toBe(false)
  const reviews = (await catalog(moderator)).queue!.reviews.filter((r) => [id, next].includes(r.listing))
  expect(reviews).toHaveLength(2)
})
