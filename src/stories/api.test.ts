import { describe, expect, it, vi } from 'vitest'

// CI runs the unit tests without Supabase keys: the real client throws at import.
vi.mock('@/lib/supabase', () => ({ supabase: {}, supabaseUrl: '', supabaseAnonKey: '' }))
const { copyMetaId, existingStory, importPack, publishPack, sceneCount, storyContent } = await import('./api')
type PackStore = import('./api').PackStore
type Row = import('@/lib/supabase').Tables<'stories'>

const meta = { id: 'x', title: 'X', lang: 'fr' }

/** A keeper's stories and Storage folder in memory; uploads fail from the file named `failAt`. */
function fakeStore(rows: Row[] = [], objects: string[] = [], failAt?: string) {
  const state = { rows: rows.map((r) => ({ ...r })), objects: new Set(objects), storyJson: new Map<string, unknown>() }
  const folder = (r: { id: string; pack_revision?: string | null }) => r.pack_revision ?? r.id
  const store: PackStore = {
    find: async () => state.rows[0] ?? null,
    read: async (id) => state.rows.find((r) => r.id === id) ?? null,
    commit: async (target, content, previous) => {
      const row: Row = {
        visibility: 'private', copied_from: null, created_at: '', updated_at: '', published_at: null,
        lang: null, summary: null, title: null, ...previous, ...target, pack_revision: target.pack_revision!, content,
      }
      state.rows = [row]
      return row
    },
    writePack: async (r, story, files, onProgress) => {
      state.storyJson.set(folder(r), story)
      onProgress?.(1, files.length + 1)
      for (const [i, f] of files.entries()) {
        if (f.path === failAt) throw new Error(`${f.path} : refused`)
        state.objects.add(`${folder(r)}/${f.path}`)
        onProgress?.(i + 2, files.length + 1)
      }
    },
    deletePack: async (r) => {
      state.storyJson.delete(folder(r))
      for (const p of r.pack_files) state.objects.delete(`${folder(r)}/${p}`)
    },
  }
  return { store, state }
}

const file = (path: string) => ({ path, data: new Uint8Array([1]), type: 'image/png' })
const storyOf = (title: string) => ({ format: 'grimoire-story/1', meta: { ...meta, title }, acts: [] })

describe('pack re-import: finding the story to replace', () => {
  const saved = { id: 'old' }

  it('finds the keeper’s story, or none', () => {
    expect(existingStory({ data: [saved], error: null }, 'x')).toBe(saved)
    expect(existingStory({ data: [], error: null }, 'x')).toBeNull()
  })

  it('fails when the lookup failed, instead of importing a duplicate', () => {
    expect(() => existingStory({ data: null, error: new Error('network') }, 'x')).toThrow('network')
  })

  it('fails when several stories share the identifier, instead of adding one more', () => {
    expect(() => existingStory({ data: [saved, { ...saved, id: 'other' }], error: null }, 'x'))
      .toThrow('Plusieurs de tes histoires portent cet identifiant (garde-en une seule, puis réimporte) : x')
  })

  it('imports nothing when the lookup fails', async () => {
    const { store, state } = fakeStore()
    store.find = async () => { throw new Error('network') }
    await expect(importPack(store, 'keeper', storyOf('New'), [file('images/a.png')])).rejects.toThrow('network')
    expect(state.rows).toEqual([])
    expect([...state.objects]).toEqual([])
  })
})

describe('copyMetaId', () => {
  it('gives each copy of a story its own identifier, valid in story.json', () => {
    const first = copyMetaId('the-story')
    const second = copyMetaId('the-story')
    expect(first).not.toBe(second)
    for (const id of [first, second]) expect(id).toMatch(/^the-story-copy-[a-z0-9]{8}$/)
    expect(copyMetaId('the-story', 'ABCDEF12-3456')).toBe('the-story-copy-abcdef12')
  })
})

describe('importPack', () => {
  it('creates a private story with its files', async () => {
    const { store, state } = fakeStore()
    const { row, replaced } = await importPack(store, 'keeper', storyOf('New'), [file('images/a.png')])
    expect(replaced).toBe(false)
    expect(row.pack_files).toEqual(['images/a.png'])
    expect(state.rows).toHaveLength(1)
    expect([...state.objects]).toEqual([`${row.pack_revision}/images/a.png`])
  })

  it('leaves nothing behind when a new story’s upload fails', async () => {
    const { store, state } = fakeStore([], [], 'images/b.png')
    await expect(importPack(store, 'keeper', storyOf('New'), [file('images/a.png'), file('images/b.png')])).rejects.toThrow('images/b.png : refused')
    expect(state.rows).toEqual([])
    expect([...state.objects]).toEqual([])
    expect(state.storyJson.size).toBe(0)
  })

  const saved: Row = {
    id: 'old', pack_revision: null, owner_id: 'keeper', content: storyOf('Old'), pack_files: ['images/old.png'], visibility: 'private', copied_from: null,
    created_at: '', updated_at: '', published_at: null, lang: null, summary: null, title: null,
  }

  it('updates the story with the same meta.id: content and file list together', async () => {
    const { store, state } = fakeStore([saved], ['old/images/old.png'])
    const { row, replaced } = await importPack(store, 'keeper', storyOf('Edited'), [file('images/new.png')])
    expect(replaced).toBe(true)
    expect(row.id).toBe('old')
    expect(state.rows[0]).toMatchObject({ content: storyOf('Edited'), pack_files: ['images/new.png'] })
    expect([...state.objects]).toEqual([`${row.pack_revision}/images/new.png`])
  })

  it('isolates same-path uploads when a later file fails', async () => {
    const { store, state } = fakeStore([saved], ['old/images/old.png'], 'images/b.png')
    await expect(importPack(store, 'keeper', storyOf('Edited'), [file('images/old.png'), file('images/b.png')])).rejects.toThrow('refused')
    expect(state.rows[0]).toEqual(saved)
    expect([...state.objects]).toEqual(['old/images/old.png'])
    expect(state.storyJson.size).toBe(0)
  })

  it('keeps old assets when publication fails and reconciles a lost response', async () => {
    const { store, state } = fakeStore([saved], ['old/images/old.png'])
    const commit = store.commit
    store.commit = async () => { throw new Error('conflict') }
    await expect(importPack(store, 'keeper', storyOf('New'), [])).rejects.toThrow('conflict')
    expect([...state.objects]).toEqual(['old/images/old.png'])
    store.commit = async (...args) => { await commit(...args); throw new Error('offline') }
    const { row } = await importPack(store, 'keeper', storyOf('New'), [file('images/x.png')])
    expect([...state.objects]).toEqual([`${row.pack_revision}/images/x.png`])
  })

  it('does not publish a partial marketplace copy', async () => {
    const { store, state } = fakeStore()
    await expect(publishPack(store, 'keeper', storyOf('Copy'), null, ['a'], async () => {
      throw new Error('copy failed')
    }, 'marketplace')).rejects.toThrow('copy failed')
    expect(state.rows).toHaveLength(0)
  })
})

describe('storyContent', () => {
  it('gives every act its scenes, so a damaged saved story still shows', () => {
    const saved = { format: 'grimoire-story/1', meta, acts: [{ id: 'a1', title: 'I', scenes: [{ id: 's1', title: 'S' }, null] }, { id: 'a2', title: 'II' }, null] }
    const story = storyContent(saved)
    expect(story.acts).toEqual([{ id: 'a1', title: 'I', scenes: [{ id: 's1', title: 'S' }] }, { id: 'a2', title: 'II', scenes: [] }])
    expect(sceneCount(story)).toBe(1)
  })

  it('reads a story without acts as an empty one', () => {
    expect(storyContent({ format: 'grimoire-story/1', meta }).acts).toEqual([])
    expect(sceneCount(storyContent({ format: 'grimoire-story/1', meta, acts: 'oops' }))).toBe(0)
  })

  it('leaves a well-formed story as it is', () => {
    const saved = { format: 'grimoire-story/1', meta, acts: [{ id: 'a1', title: 'I', scenes: [{ id: 's1', title: 'S', lead: 'L' }] }], npcs: [{ id: 'n', name: 'N' }] }
    expect(storyContent(saved)).toEqual(saved)
  })
})
