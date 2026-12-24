// Security rules (RLS) against the local Supabase stack. Run with `pnpm test:db` (needs `supabase start`).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Database, Json } from '../../src/lib/database.types'

const url = process.env.SUPABASE_URL!
const anonKey = process.env.SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

type Client = SupabaseClient<Database>
const service: Client = createClient<Database>(url, serviceKey, { auth: { persistSession: false } })

const story = (title: string, license = 'CC-BY-4.0'): Json => ({
  format: 'grimoire-story/1',
  meta: { id: title.toLowerCase().replace(/\W+/g, '-'), title, lang: 'en', license },
  acts: [{ id: 'one', title: 'One', scenes: [{ id: 'start', title: 'Start' }] }],
})

async function signUp(label: string): Promise<{ client: Client; id: string }> {
  const email = `${label}-${crypto.randomUUID()}@example.com`
  const client = createClient<Database>(url, anonKey, { auth: { persistSession: false } })
  const { data, error } = await client.auth.signUp({ email, password: 'correct-horse-battery' })
  if (error || !data.user) throw error ?? new Error('no user')
  return { client, id: data.user.id }
}

let alice: { client: Client; id: string }
let bob: { client: Client; id: string }
let admin: { client: Client; id: string }
let aliceStoryId: string
let marketplaceId: string

beforeAll(async () => {
  if (!url || !anonKey || !serviceKey) throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
  ;[alice, bob, admin] = await Promise.all([signUp('alice'), signUp('bob'), signUp('admin')])
  const { error } = await service.from('profiles').update({ is_admin: true }).eq('id', admin.id)
  if (error) throw error

  const { data, error: e2 } = await alice.client
    .from('stories')
    .insert({ owner_id: alice.id, visibility: 'private', content: story('Alice private', 'private') })
    .select('id')
    .single()
  if (e2) throw e2
  aliceStoryId = data.id

  const { data: m } = await service.from('stories').select('id').eq('visibility', 'marketplace').limit(1).single()
  marketplaceId = m!.id
})

describe('profiles', () => {
  it('are created on sign-up and readable by their owner only', async () => {
    const own = await alice.client.from('profiles').select('id, is_admin').eq('id', alice.id).single()
    expect(own.data).toEqual({ id: alice.id, is_admin: false })
    const other = await alice.client.from('profiles').select('id').eq('id', bob.id)
    expect(other.data).toEqual([])
  })

  it("can't be used to become admin", async () => {
    const { error } = await alice.client.from('profiles').update({ is_admin: true }).eq('id', alice.id)
    expect(error).not.toBeNull()
    const { data } = await service.from('profiles').select('is_admin').eq('id', alice.id).single()
    expect(data!.is_admin).toBe(false)
  })

  it('allow renaming yourself', async () => {
    const { error } = await alice.client.from('profiles').update({ display_name: 'Alice' }).eq('id', alice.id)
    expect(error).toBeNull()
  })

  it('allow setting and removing your own photo, image data only', async () => {
    const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    expect((await alice.client.from('profiles').update({ photo }).eq('id', alice.id)).error).toBeNull()
    const bad = await alice.client.from('profiles').update({ photo: 'https://example.com/a.jpg' }).eq('id', alice.id)
    expect(bad.error).not.toBeNull()
    // Someone else's photo: RLS matches no row.
    await bob.client.from('profiles').update({ photo: null }).eq('id', alice.id)
    const { data } = await service.from('profiles').select('photo').eq('id', alice.id).single()
    expect(data!.photo).toBe(photo)
    expect((await alice.client.from('profiles').update({ photo: null }).eq('id', alice.id)).error).toBeNull()
  })
})

describe('stories', () => {
  it('marketplace stories are visible to everyone signed in', async () => {
    const { data } = await bob.client.from('stories').select('id').eq('id', marketplaceId)
    expect(data).toHaveLength(1)
  })

  it('private stories are visible to their owner only, admins included', async () => {
    expect((await alice.client.from('stories').select('id').eq('id', aliceStoryId)).data).toHaveLength(1)
    expect((await bob.client.from('stories').select('id').eq('id', aliceStoryId)).data).toEqual([])
    expect((await admin.client.from('stories').select('id').eq('id', aliceStoryId)).data).toEqual([])
  })

  it("other users can't change or delete a private story", async () => {
    const upd = await bob.client.from('stories').update({ content: story('Hacked') }).eq('id', aliceStoryId).select('id')
    expect(upd.data ?? []).toEqual([])
    const del = await bob.client.from('stories').delete().eq('id', aliceStoryId).select('id')
    expect(del.data ?? []).toEqual([])
    const { data } = await service.from('stories').select('title').eq('id', aliceStoryId).single()
    expect(data!.title).toBe('Alice private')
  })

  it("a user can't create a story for someone else", async () => {
    const { error } = await bob.client.from('stories').insert({ owner_id: alice.id, visibility: 'private', content: story('Forged') })
    expect(error).not.toBeNull()
  })

  it("regular users can't publish to the marketplace", async () => {
    const { error } = await alice.client.from('stories').insert({ owner_id: null, visibility: 'marketplace', content: story('Mine') })
    expect(error).not.toBeNull()
    const move = await alice.client.from('stories').update({ visibility: 'marketplace', owner_id: null }).eq('id', aliceStoryId).select('id')
    expect(move.error ?? (move.data?.length === 0 ? 'no rows' : null)).not.toBeNull()
  })

  it("regular users can't edit or delete marketplace stories", async () => {
    const upd = await alice.client.from('stories').update({ content: story('Vandalised') }).eq('id', marketplaceId).select('id')
    expect(upd.data ?? []).toEqual([])
    const del = await alice.client.from('stories').delete().eq('id', marketplaceId).select('id')
    expect(del.data ?? []).toEqual([])
  })

  it('admins can publish to the marketplace', async () => {
    const { data, error } = await admin.client
      .from('stories')
      .insert({ owner_id: null, visibility: 'marketplace', content: story('Admin pick'), published_at: new Date().toISOString() })
      .select('id')
      .single()
    expect(error).toBeNull()
    await admin.client.from('stories').delete().eq('id', data!.id)
  })

  it('nobody, admins included, can publish a story licensed "private"', async () => {
    const { error } = await admin.client
      .from('stories')
      .insert({ owner_id: null, visibility: 'marketplace', content: story('Book import', 'private') })
    expect(error).not.toBeNull()
  })
})

describe('characters and games', () => {
  it('are private to their owner', async () => {
    const c = await alice.client.from('characters').insert({ data: { name: 'Ada' } }).select('id').single()
    expect(c.error).toBeNull()
    expect((await bob.client.from('characters').select('id').eq('id', c.data!.id)).data).toEqual([])

    const g = await alice.client.from('games').insert({ story_id: marketplaceId, state: { scene: 'x' } }).select('id').single()
    expect(g.error).toBeNull()
    expect((await bob.client.from('games').select('id').eq('id', g.data!.id)).data).toEqual([])
  })

  it("can't start a game on someone else's private story", async () => {
    const { error } = await bob.client.from('games').insert({ story_id: aliceStoryId, state: {} })
    expect(error).not.toBeNull()
  })
})

describe('imports', () => {
  it("users can't create or delete import records (the quota)", async () => {
    const ins = await alice.client.from('story_imports').insert({ owner_id: alice.id, page_count: 1 })
    expect(ins.error).not.toBeNull()

    const { data: row } = await service.from('story_imports').insert({ owner_id: alice.id, page_count: 3 }).select('id').single()
    await alice.client.from('story_imports').delete().eq('id', row!.id)
    const { data } = await service.from('story_imports').select('id').eq('id', row!.id)
    expect(data).toHaveLength(1)
    expect((await alice.client.from('story_imports').select('id').eq('id', row!.id)).data).toHaveLength(1)
    expect((await bob.client.from('story_imports').select('id').eq('id', row!.id)).data).toEqual([])
  })

  it("users can't create, change or delete story creations (the creator's quota), only read their own", async () => {
    const ins = await alice.client.from('story_creations').insert({ owner_id: alice.id, brief: {} })
    expect(ins.error).not.toBeNull()

    const { data: row } = await service.from('story_creations').insert({ owner_id: alice.id, brief: {} }).select('id').single()
    await alice.client.from('story_creations').update({ outline_count: 0, status: 'succeeded' }).eq('id', row!.id)
    await alice.client.from('story_creations').delete().eq('id', row!.id)
    const { data } = await service.from('story_creations').select('status').eq('id', row!.id)
    expect(data).toEqual([{ status: 'outlined' }])
    expect((await alice.client.from('story_creations').select('id').eq('id', row!.id)).data).toHaveLength(1)
    expect((await bob.client.from('story_creations').select('id').eq('id', row!.id)).data).toEqual([])
  })

  it('uploads are confined to your own folder', async () => {
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
    const own = await alice.client.storage.from('import-pages').upload(`${alice.id}/t/001.png`, png)
    expect(own.error).toBeNull()
    const other = await alice.client.storage.from('import-pages').upload(`${bob.id}/t/001.png`, png)
    expect(other.error).not.toBeNull()
    const peek = await bob.client.storage.from('import-pages').download(`${alice.id}/t/001.png`)
    expect(peek.error).not.toBeNull()
    await alice.client.storage.from('import-pages').remove([`${alice.id}/t/001.png`])
  })
})

describe('story packs (Storage)', () => {
  const json = () => new Blob(['{}'], { type: 'application/json' })

  it('a keeper writes and reads only their own packs', async () => {
    const own = await alice.client.storage.from('story-packs').upload(`${alice.id}/s1/story.json`, json(), { upsert: true })
    expect(own.error).toBeNull()
    expect((await alice.client.storage.from('story-packs').download(`${alice.id}/s1/story.json`)).error).toBeNull()
    expect((await bob.client.storage.from('story-packs').download(`${alice.id}/s1/story.json`)).error).not.toBeNull()
    expect((await bob.client.storage.from('story-packs').upload(`${alice.id}/s1/images/x.png`, json())).error).not.toBeNull()
    await bob.client.storage.from('story-packs').remove([`${alice.id}/s1/story.json`])
    expect((await alice.client.storage.from('story-packs').download(`${alice.id}/s1/story.json`)).error).toBeNull()
  })

  it('everyone reads marketplace packs, only admins write them', async () => {
    const path = `marketplace/${marketplaceId}/story.json`
    expect((await admin.client.storage.from('story-packs').upload(path, json(), { upsert: true })).error).toBeNull()
    expect((await bob.client.storage.from('story-packs').download(path)).error).toBeNull()
    expect((await alice.client.storage.from('story-packs').upload(`marketplace/${marketplaceId}/images/x.png`, json())).error).not.toBeNull()
  })
})

describe('players', () => {
  it('are private to their keeper, with one name per keeper', async () => {
    const p = await alice.client.from('players').insert({ name: 'Camille' }).select('id, owner_id').single()
    expect(p.error).toBeNull()
    expect(p.data!.owner_id).toBe(alice.id)
    expect((await bob.client.from('players').select('id').eq('id', p.data!.id)).data).toEqual([])
    expect((await alice.client.from('players').insert({ name: ' camille ' })).error?.code).toBe('23505')
    expect((await bob.client.from('players').insert({ name: 'Camille' })).error).toBeNull()
    expect((await bob.client.from('players').insert({ owner_id: alice.id, name: 'Forged' })).error).not.toBeNull()
  })

  it("an investigator can only be given to one of its keeper's players", async () => {
    const mine = await alice.client.from('players').insert({ name: 'Dominique' }).select('id').single()
    const theirs = await bob.client.from('players').insert({ name: 'Eden' }).select('id').single()
    const c = await alice.client.from('characters').insert({ data: { name: 'Ada' }, player_id: mine.data!.id }).select('id').single()
    expect(c.error).toBeNull()
    const steal = await alice.client.from('characters').update({ player_id: theirs.data!.id }).eq('id', c.data!.id)
    expect(steal.error).not.toBeNull()
  })

  it('removing a player keeps their investigators, without player', async () => {
    const p = await alice.client.from('players').insert({ name: 'Frédérique' }).select('id').single()
    const c = await alice.client.from('characters').insert({ data: { name: 'Bea' }, player_id: p.data!.id }).select('id').single()
    expect((await alice.client.from('players').delete().eq('id', p.data!.id)).error).toBeNull()
    const { data } = await alice.client.from('characters').select('player_id, owner_id').eq('id', c.data!.id).single()
    expect(data).toEqual({ player_id: null, owner_id: alice.id })
  })
})

describe('feedback', () => {
  it('keepers send feedback as themselves and read only their own', async () => {
    const sent = await alice.client.from('feedback').insert({ kind: 'idea', message: 'More fog', page: '/stories', lang: 'en' })
    expect(sent.error).toBeNull()
    const own = await alice.client.from('feedback').select('owner_id, kind, status, contact_ok')
    expect(own.data).toContainEqual({ owner_id: alice.id, kind: 'idea', status: 'new', contact_ok: false })
    expect((await bob.client.from('feedback').select('id').eq('owner_id', alice.id)).data).toEqual([])
  })

  it("can't be forged, pre-triaged, empty or of an unknown kind", async () => {
    expect((await bob.client.from('feedback').insert({ owner_id: alice.id, kind: 'bug', message: 'Forged' })).error).not.toBeNull()
    expect((await bob.client.from('feedback').insert({ kind: 'bug', message: 'Hi', status: 'done' })).error).not.toBeNull()
    expect((await bob.client.from('feedback').insert({ kind: 'bug', message: '   ' })).error).not.toBeNull()
    expect((await bob.client.from('feedback').insert({ kind: 'spam', message: 'Hi' })).error).not.toBeNull()
    expect((await bob.client.from('feedback').insert({ kind: 'bug', message: 'x'.repeat(4001) })).error).not.toBeNull()
  })

  it('admins read everyone’s feedback and change only its status; keepers change nothing', async () => {
    const { data: row } = await service.from('feedback').insert({ owner_id: bob.id, kind: 'bug', message: 'Dice stuck' }).select('id').single()
    // A keeper's update matches no row (RLS), even on their own feedback.
    await bob.client.from('feedback').update({ status: 'done' }).eq('id', row!.id)
    expect((await service.from('feedback').select('status').eq('id', row!.id).single()).data!.status).toBe('new')

    const all = await admin.client.from('feedback').select('id').eq('id', row!.id)
    expect(all.data).toHaveLength(1)
    expect((await admin.client.from('feedback').update({ status: 'read' }).eq('id', row!.id)).error).toBeNull()
    expect((await admin.client.from('feedback').update({ message: 'Rewritten' }).eq('id', row!.id)).error).not.toBeNull()
    expect((await service.from('feedback').select('status, message').eq('id', row!.id).single()).data).toEqual({ status: 'read', message: 'Dice stuck' })
  })

  it('the inbox (with the sender’s e-mail) is for admins only, filtered by status and kind', async () => {
    const { data: row } = await service.from('feedback')
      .insert({ owner_id: alice.id, kind: 'praise', message: 'Lovely candles', contact_ok: true }).select('id').single()
    expect((await alice.client.rpc('feedback_inbox')).error?.code).toBe('42501')
    const anon = createClient<Database>(url, anonKey, { auth: { persistSession: false } })
    expect((await anon.rpc('feedback_inbox')).error).not.toBeNull()

    const praise = await admin.client.rpc('feedback_inbox', { p_status: 'new', p_kind: 'praise' })
    expect(praise.error).toBeNull()
    const mine = praise.data!.find((r) => r.id === row!.id)
    expect(mine).toMatchObject({ owner_id: alice.id, contact_ok: true, message: 'Lovely candles' })
    expect(mine!.email).toMatch(/^alice-.*@example\.com$/)
    expect(praise.data!.every((r) => r.kind === 'praise' && r.status === 'new')).toBe(true)
    const bugs = await admin.client.rpc('feedback_inbox', { p_kind: 'bug' })
    expect(bugs.data!.some((r) => r.id === row!.id)).toBe(false)
  })

  it('a keeper sends at most 20 a day', async () => {
    const carol = await signUp('carol')
    const rows = Array.from({ length: 20 }, (_, i) => ({ kind: 'other', message: `Note ${i}` }))
    expect((await carol.client.from('feedback').insert(rows)).error).toBeNull()
    const over = await carol.client.from('feedback').insert({ kind: 'other', message: 'One more' })
    expect(over.error?.message).toContain('feedback_limit')
  })

  it("a keeper can't date a message: the limit counts it, and the inbox order is the server's", async () => {
    const dave = await signUp('dave')
    const before = Date.now()
    for (const created_at of ['2020-01-01T00:00:00Z', '2099-01-01T00:00:00Z']) {
      const sent = await dave.client.from('feedback').insert({ kind: 'other', message: 'Dated', created_at }).select('created_at').single()
      expect(sent.error).toBeNull()
      const at = new Date(sent.data!.created_at).getTime()
      // The server's clock, give or take a minute of drift between it and this machine.
      expect(Math.abs(at - before)).toBeLessThan(60_000)
    }
    const old = Array.from({ length: 18 }, (_, i) => ({ kind: 'other', message: `Old ${i}`, created_at: '2020-01-01T00:00:00Z' }))
    expect((await dave.client.from('feedback').insert(old)).error).toBeNull()
    const over = await dave.client.from('feedback').insert({ kind: 'other', message: 'One more', created_at: '2020-01-01T00:00:00Z' })
    expect(over.error?.message).toContain('feedback_limit')
  })
})

describe('durable scan checkpoints', () => {
  it('only lets the service claim a page range once and rolls back a failed publication', async () => {
    const { data: row } = await service.from('story_imports').insert({ owner_id: alice.id }).select('id').single()
    const claim = { p_owner: alice.id, p_import: row!.id, p_offset: 0, p_pages: 2 }
    expect((await alice.client.rpc('claim_import_batch', claim)).error).not.toBeNull()
    expect((await alice.client.rpc('expired_import_pages')).error).not.toBeNull()
    const results = await Promise.all([service.rpc('claim_import_batch', claim), service.rpc('claim_import_batch', claim)])
    expect(results.map((r) => r.error)).toEqual([null, null])
    const ids = results.map((r) => r.data).filter(Boolean)
    expect(ids).toHaveLength(1)
    const finish = {
      p_owner: alice.id, p_import: row!.id, p_offset: 0, p_batch: ids[0]!,
      p_content: story('Checkpoint'), p_draft: {}, p_input: 1, p_output: 2,
    }
    expect((await alice.client.rpc('finish_import_batch', finish)).error).not.toBeNull()
    // The malformed acts field fails after marking the batch saved, in the same transaction.
    expect((await service.rpc('finish_import_batch', { ...finish, p_content: { acts: 'broken' } })).error).not.toBeNull()
    expect((await service.from('story_import_batches').select('active, saved').eq('id', ids[0]!).single()).data)
      .toEqual({ active: true, saved: false })
    expect((await service.rpc('finish_import_batch', finish)).error).toBeNull()
    expect((await service.rpc('claim_import_batch', claim)).data).toBeNull()
    expect((await service.from('story_imports').select('page_count').eq('id', row!.id).single()).data?.page_count).toBe(2)
  })
})

describe('private preparation and atomic launch', () => {
  const anon = createClient<Database>(url, anonKey, { auth: { persistSession: false } })
  const draft = (party: string[]) => ({
    settings: { players: party.length, hours: 2, venue: 'table', experience: 'first', tone: 'mystery' },
    party, notes: { start: 'Keeper eyes only' }, checked: [], mode: 'guided',
  })

  async function prepare(party: string[], empty = false) {
    const content = story('Case ' + crypto.randomUUID()) as Record<string, Json>
    if (empty) content.acts = []
    const { data: s } = await alice.client.from('stories').insert({ owner_id: alice.id, content })
      .select('id, updated_at').single().throwOnError()
    const { data } = await alice.client.from('keeper_preparations').insert({ story_id: s.id, draft: draft(party) })
      .select().single().throwOnError()
    const args = {
      p_id: data.id, p_revision: data.revision, p_story_updated_at: s.updated_at,
      p_pregens: { 'p:test': { data: { name: s.id } } },
    }
    return { data, args }
  }

  it('only lets the owner read, edit or discard their open draft and start their game', async () => {
    const { data, args } = await prepare(['p:test'])
    const table = 'keeper_preparations'
    expect((await anon.from(table).select()).error).toBeTruthy()
    expect((await anon.rpc('start_prepared_game', args)).error).toBeTruthy()
    expect((await bob.client.rpc('start_prepared_game', args)).error?.message).toBe('preparation_missing')
    expect((await bob.client.from(table).select().eq('id', data.id)).data).toEqual([])
    expect((await bob.client.from(table).insert({ story_id: data.story_id, draft: data.draft })).error).toBeTruthy()
    expect((await bob.client.from(table).update({ draft: draft(['p:other']) }).eq('id', data.id).select()).data).toEqual([])
    expect((await bob.client.from(table).delete().eq('id', data.id).select()).data).toEqual([])
    expect((await alice.client.from(table).update({ revision: 99 }).eq('id', data.id)).error).toBeTruthy()
    expect((await alice.client.from(table).insert({ story_id: data.story_id, draft: data.draft })).error?.code).toBe('23505')
    const result = await alice.client.from(table).delete().eq('id', data.id).select('id')
    expect(result.data).toEqual([{ id: data.id }])
    const shared = await alice.client.from(table).insert({ story_id: marketplaceId, draft: data.draft }).select('id').single()
    expect(shared.error).toBeNull()
  })

  it('rejects stale changes and launches from a stale draft or an updated scenario', async () => {
    const { data, args } = await prepare(['p:test'])
    const update = () => alice.client.from('keeper_preparations').update({ draft: draft(['p:other']) })
      .eq('id', data.id).eq('revision', data.revision).select('revision')
    expect((await update()).data).toEqual([{ revision: 2 }])
    expect((await update()).data).toEqual([])
    expect((await alice.client.rpc('start_prepared_game', args)).error?.message).toBe('preparation_changed')
    await alice.client.from('stories').update({ content: story('New case') }).eq('id', data.story_id).throwOnError()
    expect((await alice.client.rpc('start_prepared_game', { ...args, p_revision: 2 })).error?.message).toBe('story_changed')
  })

  it('rolls back earlier character inserts on invalid, duplicated or foreign seats and missing scenes', async () => {
    const { data: foreign } = await bob.client.from('characters').insert({ data: { name: 'Bea' } }).select('id').single().throwOnError()
    for (const seat of ['p:unknown', 'p:test', foreign.id, crypto.randomUUID()]) {
      const { data, args } = await prepare(['p:test', seat])
      expect((await alice.client.rpc('start_prepared_game', args)).error?.message).toBe('invalid_party')
      expect((await alice.client.from('games').select().eq('story_id', data.story_id)).data).toEqual([])
      expect((await alice.client.from('characters').select().eq('name', data.story_id)).data).toEqual([])
    }
    const { args } = await prepare(['p:test'], true)
    expect((await alice.client.rpc('start_prepared_game', args)).error?.message).toBe('no_opening_scene')
  })

  it('concurrent launches make one game with ordered seats and leave notes private to that game', async () => {
    const { data: owned } = await alice.client.from('characters').insert({ data: { name: 'Ada' } }).select('id').single().throwOnError()
    const { data, args } = await prepare([owned.id, 'p:test'])
    const launch = () => alice.client.rpc('start_prepared_game', args).throwOnError()
    const [a, b] = await Promise.all([launch(), launch()])
    expect(a.data).toBeTruthy()
    expect(a.data).toBe(b.data)
    expect((await launch()).data).toBe(a.data)
    const copies = await alice.client.from('characters').select('id').eq('name', data.story_id).single().throwOnError()
    const games = await alice.client.from('games').select('id, state').eq('story_id', data.story_id)
    expect(games.data).toEqual([{ id: a.data, state: {
      scene: 'start', done: [], party: [{ characterId: owned.id }, { characterId: copies.data.id }],
    } }])
    const prep = await alice.client.from('keeper_preparations').select('draft').eq('game_id', a.data).single()
    expect(prep.data?.draft).toEqual(data.draft)
    expect((await alice.client.from('keeper_preparations').update({ draft: draft(['p:other']) }).eq('id', data.id).select()).data).toEqual([])
    expect((await alice.client.from('keeper_preparations').insert({ story_id: data.story_id, draft: data.draft })).error).toBeNull()
  })
})

describe('private map and item originals', () => {
  it.each(['map', 'item'])('keeps each %s readable and editable only by its owner', async kind => {
    const body = kind === 'map' ? { title: 'The attic' } : { name: 'Brass key' }
    const mine = alice.client.from('keeper_creations')
    const other = bob.client.from('keeper_creations')
    const { data } = await mine.insert({ kind, body }).select('id').single().throwOnError()
    expect((await other.select().eq('id', data.id)).data).toEqual([])
    expect((await other.update({ revision: 2 }).eq('id', data.id).select()).data).toEqual([])
    expect((await other.delete().eq('id', data.id).select()).data).toEqual([])
    expect((await other.insert({ kind, body, owner_id: alice.id })).error).not.toBeNull()
    expect((await mine.update({ revision: 2 }).eq('id', data.id).eq('revision', 1).select('id')).data).toEqual([data])
    expect((await mine.delete().eq('id', data.id).eq('revision', 1).select()).data).toEqual([])
    expect((await mine.delete().eq('id', data.id).select('id')).data).toEqual([data])
  })
})
