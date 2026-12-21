import { expect, test } from 'vitest'
import { z } from 'zod'
import { keeper, uuid } from './table-fixture.ts'
import { manuscript } from './writing-fixture.ts'

test('protects drafts, compares versions and recovers when the new folder is incomplete', async () => {
  const { m, run, id } = await manuscript()
  const { db: other } = await keeper()
  expect(m.origin).toBe('original')
  const { error } = await other.rpc('workshop', { p_action: 'get', p_data: { id } })
  expect(error?.message).toBe('missing_draft')
  const body = { ...m.body, custom: { preserve: 'opaque' } }
  const saved = await run('save', { body, version: m.version, origin: 'community' })
  expect(saved.origin).toBe('original')
  expect(saved.body).toEqual(body)
  expect(await run('save', { body, version: m.version })).toEqual(saved)
  await expect(run('save', { body: m.body, version: m.version })).rejects.toMatchObject({
    message: 'draft_changed',
  })
  await expect(
    run('publish', { version: saved.version, revision: uuid(), files: ['doc.png'] }),
  ).rejects.toMatchObject({ message: 'missing_asset' })
  expect(await run('get')).toEqual(saved)
})

test('pins new games to the edition they started with and keeps past editions after restoring', async () => {
  const { m, db, run, publish, owner } = await manuscript()
  const first = await publish(m)
  expect(await run('publish', first.input)).toEqual(first.current)
  const story_id = first.current.story_id!
  const start = async () => {
    const { data } = await db
      .from('games')
      .insert({ story_id, state: { scene: 'opening', party: [] } })
      .select('id')
      .single()
      .throwOnError()
    return data.id
  }
  const edition = async (p_game: string) => (await db.rpc('game_edition', { p_game }).throwOnError()).data
  const game = await start()
  const body = { ...m.body, meta: { ...m.body.meta, title: 'Another train' } }
  const second = await publish(await run('save', { body, version: first.current.version }))
  expect(await edition(game)).toMatchObject({ content: m.body, pack_revision: first.input.revision })
  expect(await edition(await start())).toMatchObject({ content: body, pack_revision: second.input.revision })
  const { db: other } = await keeper()
  expect((await other.rpc('game_edition', { p_game: game })).data).toBeNull()
  const titles = (await db.rpc('active_games').throwOnError()).data
  expect(titles.map((row) => row.title)).toEqual(['Another train', 'Night Train'])
  expect((await other.rpc('active_games').throwOnError()).data).toEqual([])
  const folder = `${owner}/${story_id}/${first.input.revision}`
  expect((await db.rpc('referenced_pack_paths', { p_folder: folder })).data).toContain(folder + '/story.json')
  const restored = await run('restore', { version: second.current.version, revision: first.input.revision })
  expect(restored.body).toEqual(m.body)
  expect(restored.editions.map((e) => e.num)).toEqual([2, 1])
  const root = owner + '/' + m.target
  const listing = { p_folder: root }
  const files = (await db.rpc('referenced_pack_paths', listing).throwOnError()).data
  expect(files.sort()).toEqual([first, second].map((e) => root + '/' + e.input.revision + '/story.json').sort())
  expect((await other.rpc('referenced_pack_paths', listing).throwOnError()).data).toEqual([])
  expect(await edition(await start())).toMatchObject({ content: body })
})

test('shows missing scene IDs, requires replacements, and migrates an engine save explicitly', async () => {
  const { m, db, run, publish } = await manuscript()
  const initial = await publish(m)
  const { data: g } = await db
    .from('games')
    .insert({
      story_id: initial.current.story_id!,
      state: {
        scene: 'opening',
        party: [],
        done: ['opening'],
        legacy: {
          scen: {
            [m.body.meta.id]: {
              scene: 'opening',
              done: { opening: true },
              active: 'a',
              groups: [
                { id: 'a', scene: 'opening' },
                { id: 'b', scene: 'opening' },
              ],
            },
          },
        },
      },
    })
    .select('id')
    .single()
    .throwOnError()
  const body = structuredClone(m.body)
  body.acts[0].scenes[0].id = 'platform'
  await publish(await run('save', { body, version: initial.current.version }))
  const ask = (p_version?: string, p_replace = {}) =>
    db.rpc('adopt_edition', { p_game: g.id, p_version, p_replace })
  const comparison = (await ask().throwOnError()).data as { version: string; removed: string[] }
  expect(comparison.removed).toEqual(['opening'])
  expect((await ask(comparison.version)).error?.message).toBe('invalid_replacement')
  expect((await ask(comparison.version, { opening: 'platform' }).throwOnError()).data).toEqual({
    scene: 'platform',
  })
  const { data } = await db.from('games').select('state').eq('id', g.id).single().throwOnError()
  expect(data.state).toMatchObject({
    scene: 'platform',
    done: ['platform'],
    legacy: {
      scen: {
        [m.body.meta.id]: {
          scene: 'platform',
          done: { platform: true },
          groups: [
            { id: 'a', scene: 'platform' },
            { id: 'b', scene: 'platform' },
          ],
        },
      },
    },
  })
  expect((await ask(comparison.version, { opening: 'platform' })).error?.message).toBe('game_changed')
  expect(
    (await db.rpc('save_game_state', { p_game: g.id, p_state: { scene: 'opening' }, p_removed: [] })).error
      ?.message,
  ).toBe('game_changed')
})

test('stages complete images without changing the last playable edition or its referenced pack', async () => {
  const { m, db, run, publish, owner } = await manuscript()
  const { current } = await publish(m)
  expect(current.provenance).toEqual({ origin: 'original' })
  const revision = uuid()
  const folder = owner + '/' + m.target + '/' + revision
  const path = 'images/' + uuid() + '.webp'
  const media = { revision, path, version: current.version }
  const bucket = db.storage.from('story-packs')
  const json = await bucket.upload(folder + '/story.json', JSON.stringify(current.body), {
    contentType: 'application/json',
  })
  expect(json.error).toBeNull()
  await expect(run('media', media)).rejects.toMatchObject({ message: 'missing_asset' })
  expect(await run('get')).toEqual(current)
  expect(
    (await bucket.upload(folder + '/' + path, new Uint8Array([99]), { contentType: 'image/webp' })).error,
  ).toBeNull()
  const draft = await run('media', media)
  expect(draft.pack_files).toEqual([path])
  expect(await run('media', media)).toEqual(draft)
  expect((await db.rpc('referenced_pack_paths', { p_folder: folder })).data).toContain(folder + '/' + path)
  const { data: story } = await db
    .from('stories')
    .select('pack_revision')
    .eq('id', m.target)
    .single()
    .throwOnError()
  expect(story.pack_revision).toBe(current.pack_revision)
  const stale = owner + '/' + m.target + '/' + current.pack_revision
  expect((await db.rpc('referenced_pack_paths', { p_folder: stale })).data).toContain(stale + '/story.json')
  await expect(run('publish', { revision, files: [], version: draft.version })).rejects.toMatchObject({
    message: 'manifest_changed',
  })
})

test('keeps rights information independent of editable imported fields', async () => {
  const { db, m, run } = await manuscript()
  const { data } = await db
    .from('stories')
    .insert({
      owner_id: m.owner_id,
      content: z.json().parse({
        ...m.body,
        meta: { ...m.body.meta, source: 'An imported work', license: 'private', author: 'Eve' },
      }),
    })
    .select('id')
    .single()
    .throwOnError()
  const old = await run('edit', { story: data.id })
  const changed = await run('save', { id: old.id, version: old.version, body: m.body })
  expect(changed.provenance).toEqual({
    origin: 'existing',
    source: 'An imported work',
    license: 'private',
    author: 'Eve',
  })
})

test('previews frozen and working text for one audience without exposing another role or the graph', async () => {
  const { m, run, publish } = await manuscript()
  const draft = await run('save', {
    version: m.version,
    body: {
      ...m.body,
      handouts: [{ id: 'ticket', title: 'Ticket', text: 'Car seven', image: 'PRIVATE.jpg' }],
      investigation: {
        props: [{ handout: 'ticket', style: 'letter', interpretation: 'SECRET-HISTORY' }],
        roles: [
          { id: 'guard', title: 'The guard', secret: 'You heard a whistle', goal: 'Find the train' },
          { id: 'driver', title: 'The driver', secret: 'OTHER-SECRET' },
        ],
      },
    },
  })
  const args = { version: draft.version, handout: 'ticket', audience: 'table' }
  expect(await run('rehearse', args)).toEqual({ title: 'Ticket', body: 'Car seven', template: 'letter' })
  await expect(run('rehearse', { ...args, role: 'guard' })).rejects.toMatchObject({ message: 'invalid_preview' })
  expect(await run('rehearse', { ...args, audience: 'seat', role: 'guard' })).toEqual({
    title: 'The guard',
    body: 'You heard a whistle\n\nFind the train',
  })
  const { current, input } = await publish(draft)
  const changed = await run('save', { version: current.version, body: m.body })
  await expect(run('rehearse', args)).rejects.toMatchObject({ message: 'draft_changed' })
  expect((await run('edition', { revision: input.revision })).body).toEqual(draft.body)
  expect(await run('rehearse', { ...args, revision: input.revision })).toEqual({
    title: 'Ticket',
    body: 'Car seven',
    template: 'letter',
  })
  const stranger = await keeper()
  expect(
    (await stranger.db.rpc('workshop', { p_action: 'edition', p_data: { id: m.id, revision: input.revision } }))
      .error?.message,
  ).toBe('missing_draft')
  expect(await run('get')).toEqual(changed)
})
