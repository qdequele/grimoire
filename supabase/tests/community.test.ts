import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import type { Manuscript } from '../../src/writing/api'
import { keeper, service, table, uuid } from './table-fixture.ts'
import { manuscript } from './writing-fixture.ts'

type Db = Awaited<ReturnType<typeof keeper>>['db']
interface Status {
  open: boolean
  admin: boolean
  proof: string
  target: string
  body: unknown
  publications: Array<{ id: string; reviews: Array<{ body: string | null; id: string }> }>
  mine: Array<{ id: string; state: string }>
  queue: { reports: Array<{ id: string }>; reviews: Array<{ body: string; id: string }> } | null
}
const catalog = async (db: Db, p_action = 'list', data: Record<string, unknown> = {}) =>
  (
    await db
      .rpc('community', {
        p_action,
        p_data: { op: uuid(), ...data } as Json,
      })
      .throwOnError()
  ).data as unknown as Status
let moderator: Db
let moderatorId: string | undefined
const configure = (enabled: boolean) =>
  catalog(moderator, 'configure', {
    enabled,
    accept: true,
    policy: 'Triage within two days. Remove unsafe content immediately.',
  })
beforeEach(async () => {
  const { db, id } = await keeper()
  await service.from('profiles').update({ is_admin: true }).eq('id', id).throwOnError()
  moderator = db
  moderatorId = id
  await configure(false)
})
afterEach(async () => {
  if (!moderatorId) return
  try {
    await configure(false)
  } finally {
    await service.from('profiles').update({ is_admin: false }).eq('id', moderatorId).throwOnError()
    moderatorId = undefined
  }
})

async function submission() {
  const { db, m, run, publish } = await manuscript()
  const body = {
    ...m.body,
    meta: {
      ...m.body.meta,
      summary: 'At midnight, the ticket office moves.',
      era: '1930',
      duration: '3 h',
      players: { min: 1, max: 4 },
      contentWarnings: ['Ghosts'],
    },
    overview: { secret: 'The office is the train itself.' },
  }
  const saved = await run('save', { body, version: m.version })
  const { current } = await publish(saved)
  const data = {
    edition: current.editions[0].id,
    credit: 'A. Storyteller',
    license: 'personal-play',
    access: 'Text, no sound required',
    level: 'some',
    tone: 'gothic',
  }
  return { db, run, current, data, publish, body }
}

test('requires staffed moderation and both attestations, then supports changes, appeals and a takedown', async () => {
  const { db, data } = await submission()
  await expect(catalog(db, 'configure', { enabled: true })).rejects.toBeTruthy()
  await expect(catalog(db, 'preview', data)).rejects.toMatchObject({ message: 'community_closed' })
  await expect(catalog(moderator, 'configure', { enabled: true })).rejects.toMatchObject({
    message: 'moderator_required',
  })
  await configure(true)
  const preview = await catalog(db, 'preview', data)
  await expect(catalog(db, 'submit', { ...data, proof: preview.proof })).rejects.toMatchObject({
    message: 'attestation_required',
  })
  const listing = await catalog(db, 'submit', { ...data, proof: preview.proof, rights: true, privacy: true })
  const id = listing.mine[0].id
  expect(listing.mine[0].state).toBe('submitted')
  expect(listing.queue).toBeNull()
  await expect(catalog(db, 'publish', { id })).rejects.toBeTruthy()
  await expect(catalog(db, 'approve', { id, reason: 'I like it.' })).rejects.toBeTruthy()
  await catalog(moderator, 'changes', { id, reason: 'Please clarify the credit.' })
  await catalog(db, 'appeal', { id, reason: 'The byline is my pen name.' })
  const queue = await catalog(moderator)
  const report = queue.queue!.reports.find((r) => JSON.stringify(r).includes(id))!
  await catalog(moderator, 'resolve', { id, report: report.id, reason: 'Authorship verified.' })
  await catalog(moderator, 'reopen', { id, reason: 'Check the byline again.' })
  await catalog(moderator, 'approve', { id, reason: 'Reviewed credit and text.' })
  await catalog(db, 'publish', { id })
  const reader = await keeper()
  const result = await catalog(reader.db, 'copy', { id })
  expect((await catalog(reader.db, 'copy', { id })).target).toEqual(result.target)
  const { data: copy } = await reader.db
    .rpc('workshop', { p_action: 'edit', p_data: { story: result.target } })
    .throwOnError()
  expect((copy as unknown as Manuscript).origin).toBe('community')
  await catalog(reader.db, 'rights', { id, reason: 'Please confirm author rights.' })
  await catalog(moderator, 'remove', { id, reason: 'Takedown pending review.' })
  await expect(catalog(reader.db, 'copy', { id })).rejects.toBeTruthy()
  expect(
    (await reader.db.from('stories').select('content').eq('id', result.target).single()).data?.content,
  ).toEqual(preview.body)
})

test('rejects imported origins, free-form extensions, private URLs and unverified media', async () => {
  await configure(true)
  const { db, body, run, current, publish, data } = await submission()
  await expect(
    run('save', { version: current.version, body: { ...body, meta: { ...body.meta, id: 'replacement' } } }),
  ).rejects.toMatchObject({ message: 'origin_locked' })
  let saved = current
  for (const block of [
    { ...body, meta: { ...body.meta, license: 'private' } },
    { ...body, overview: { secret: 'An embedded https://example.test/secret private URL.' } },
    { ...body, privateNotes: 'campaign material' },
    { ...body, handouts: [{ title: 'Art', id: 'art', image: 'images/missing.png' }] },
  ]) {
    const ed = await publish(await run('save', { version: saved.version, body: block }))
    saved = ed.current
    await expect(catalog(db, 'preview', { ...data, edition: saved.editions[0].id })).rejects.toBeTruthy()
  }
  const { data: imported } = await db
    .from('stories')
    .insert({ content: body as unknown as Json, owner_id: current.owner_id })
    .select('id')
    .single()
    .throwOnError()
  const edit = await run('edit', { story: imported.id })
  const rev = uuid()
  await db.storage
    .from('story-packs')
    .upload(`${current.owner_id}/${imported.id}/${rev}/story.json`, JSON.stringify(body), {
      contentType: 'application/json',
    })
  const attempted = await run('publish', {
    id: edit.id,
    version: edit.version,
    revision: rev,
    files: [],
    origin: 'original',
  })
  expect(attempted.origin).toBe('existing')
  await expect(catalog(db, 'preview', { ...data, edition: rev })).rejects.toMatchObject({
    message: 'origin_ineligible',
  })
})

test('limits anonymous feedback to the exact played revision, moderates spoilers and protects existing games on withdrawal', async () => {
  await configure(true)
  const { db, data } = await submission()
  const { proof } = await catalog(db, 'preview', data)
  const { mine } = await catalog(db, 'submit', { ...data, proof, rights: true, privacy: true })
  const id = mine[0].id
  await catalog(moderator, 'approve', { id, reason: 'Original text and rights reviewed.' })
  await catalog(db, 'publish', { id })
  const t = await table(async (reader) => (await catalog(reader, 'copy', { id })).target)
  const device = uuid()
  await t.claim(device)
  await t.seat(device, 'ready', { ready: true })
  const feedback = async (action = 'send', key = device, body = 'A spoiler about the destination.') =>
    (
      await t.anon
        .rpc('played_review', {
          p_code: t.code,
          p_device: key,
          p_action: action,
          p_data: { body, confirm: true, spoiler: true },
        })
        .throwOnError()
    ).data
  expect(await feedback()).toBeNull()
  await t.begin()
  await t.host('end')
  await expect(feedback('send', uuid())).rejects.toMatchObject({ message: 'seat_revoked' })
  expect(await feedback()).toEqual({ state: 'submitted' })
  expect(await feedback('send', device, 'A different review.')).toEqual({ state: 'submitted' })
  const second = await t.host('open', { resume: t.session })
  const another = uuid()
  const requested = await t.seat(
    another,
    'claim',
    { nickname: 'Second evening', character: t.people[0].id },
    second.code,
  )
  const approved = await t.host('approve', {
    session: second.id,
    revision: second.revision,
    seat: requested.me!.id,
  })
  await t.seat(another, 'ready', { ready: true }, second.code)
  const live = await t.host('start', { session: second.id, revision: approved.revision })
  await t.host('finish', { session: second.id, revision: live.revision })
  const duplicate = await t.anon
    .rpc('played_review', {
      p_code: second.code!,
      p_device: another,
      p_action: 'send',
      p_data: { body: 'The same investigator on another evening.', confirm: true },
    })
    .throwOnError()
  expect(duplicate.data).toBeNull()
  const mod = await catalog(moderator)
  const reports = mod.queue!.reviews.filter((r) => JSON.stringify(r).includes(id))
  expect(reports).toHaveLength(1)
  const review = reports[0].id
  expect(reports[0].body).toContain('spoiler')
  await catalog(moderator, 'allow-review', { id, review })
  const card = (await catalog(t.db)).publications.find((p) => p.id === id)!
  expect(card.reviews).toMatchObject([{ body: null, spoiler: true }])
  expect(JSON.stringify(card)).not.toMatch(/Reader|Alice|spoiler about/)
  expect((await catalog(t.db, 'spoiler', { review })).body).toContain('spoiler')
  await catalog(t.db, 'report', { id, review, reason: 'Contains a spoiler.' })
  await catalog(moderator, 'hide-review', { id, review })
  expect(await catalog(t.db, 'spoiler', { review })).toBeNull()
  await catalog(db, 'withdraw', { id })
  await expect(catalog(t.db, 'copy', { id })).rejects.toBeTruthy()
  expect((await t.db.rpc('game_edition', { p_game: t.game.id })).data).toMatchObject({
    content: { meta: { title: 'Night Train' } },
  })
})
