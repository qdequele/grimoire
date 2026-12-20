import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import type { Json } from '@/lib/database.types'
import { supabase, type Tables } from '@/lib/supabase'
import type { PackFile } from './pack'
import { type PackRow, copyPackFiles, deletePack, writePack, writeStoryJson } from './packStorage'

/** The parts of story.json the UI reads directly. The full shape is spec/story.schema.json. */
export interface StoryContent {
  format: 'grimoire-story/1'
  meta: {
    id: string
    title: string
    lang: string
    summary?: string
    players?: { min?: number; max?: number }
    duration?: string
    era?: string
    setting?: string
    author?: string
    license?: string
    tags?: string[]
    contentWarnings?: string[]
  }
  overview?: { secret?: string; steps?: string[] }
  acts: Array<{ id: string; title: string; scenes: Array<{ id: string; title: string; lead?: string }> }>
  npcs?: Array<{ id: string; name: string; role?: string }>
}

/** meta.tags entry of stories written with the story creator (set by the create-story function). */
export const CREATOR_TAG = 'grimoire-creator'

export type StoryRow = Omit<Tables<'stories'>, 'content'> & { content: StoryContent }

export const storyKeys = {
  all: ['stories'] as const,
  marketplace: () => [...storyKeys.all, 'marketplace'] as const,
  mine: (userId: string | undefined) => [...storyKeys.all, 'mine', userId] as const,
  one: (id: string) => [...storyKeys.all, 'one', id] as const,
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A saved story as the screens read it: `acts` is always a list of acts, each with its list of
 * scenes. Stories saved before the pack import checked that (or changed by hand) may lack them;
 * without this the story list and the story page would fail on them, with no way to delete them.
 */
export function storyContent(content: unknown): StoryContent {
  const story = (isObj(content) ? content : {}) as Record<string, unknown>
  const acts = (Array.isArray(story.acts) ? story.acts : []).filter(isObj).map((act) => ({
    ...act,
    scenes: (Array.isArray(act.scenes) ? act.scenes : []).filter(isObj),
  }))
  return { ...story, acts } as unknown as StoryContent
}

const asStory = (row: Tables<'stories'>): StoryRow => ({ ...row, content: storyContent(row.content) })

export function useMarketplaceStories() {
  return useQuery({
    queryKey: storyKeys.marketplace(),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stories')
        .select('*')
        .eq('visibility', 'marketplace')
        .order('published_at', { ascending: false })
      if (error) throw error
      return data.map(asStory)
    },
  })
}

export function useMyStories() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: storyKeys.mine(userId),
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stories')
        .select('*')
        .eq('owner_id', userId!)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return data.map(asStory)
    },
  })
}

export function useStory(id: string | undefined) {
  return useQuery({
    queryKey: storyKeys.one(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('stories').select('*').eq('id', id!).single()
      if (error) throw error
      return asStory(data)
    },
  })
}

/**
 * The meta.id of a copy: its own for every copy, since a pack import finds the story to replace
 * by meta.id. Lowercase letters, digits and dashes, as story.json's ids must be.
 */
export function copyMetaId(id: string, unique: string = crypto.randomUUID()): string {
  return `${id}-copy-${unique.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}`
}

/** Copy a marketplace story into the user's private stories so they can change it. */
export function useCopyStory() {
  const qc = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async (story: StoryRow) => {
      const content: StoryContent = {
        ...story.content,
        meta: { ...story.content.meta, id: copyMetaId(story.content.meta.id) },
      }
      return publishPack(packStore, session!.user.id, content, null, story.pack_files, async (target) => {
        await writeStoryJson(target, content)
        await copyPackFiles(story, target)
      }, story.id)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: storyKeys.all }),
  })
}

export function useDeleteStory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (story: StoryRow) => {
      const { error } = await supabase.from('stories').delete().eq('id', story.id)
      if (error) throw error
      await deletePack(story)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: storyKeys.all }),
  })
}

export function sceneCount(story: StoryContent) {
  return story.acts.reduce((n, a) => n + a.scenes.length, 0)
}

/**
 * Import a story pack as a private story with its files in Storage. A story with the same meta.id
 * is updated in place (its games keep working), otherwise a new one is created.
 */
export function useImportPack() {
  const qc = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async ({
      story,
      files,
      onProgress,
    }: {
      story: Record<string, unknown>
      files: PackFile[]
      onProgress?: (done: number, total: number) => void
    }): Promise<{ row: StoryRow; replaced: boolean }> => importPack(packStore, session!.user.id, story, files, onProgress),
    onSuccess: () => qc.invalidateQueries({ queryKey: storyKeys.all }),
  })
}

/** What a pack import reads and writes: the keeper's stories and their Storage folders. */
export interface PackStore {
  /** The keeper's story with this meta.id, if any; throws when the lookup fails or finds several (`existingStory`). */
  find(owner: string, metaId: string): Promise<Tables<'stories'> | null>
  commit(target: PackRow, content: Json, previous: Tables<'stories'> | null, copiedFrom?: string): Promise<Tables<'stories'>>
  read(id: string): Promise<Tables<'stories'> | null>
  writePack: typeof writePack
  deletePack: typeof deletePack
}

/**
 * The story a pack import replaces, from the lookup's answer. A failed lookup and several stories
 * with the same meta.id (nothing in the database forbids it) both stop the import: treating them
 * as "no such story" would add a duplicate while the list announced a replacement.
 */
export function existingStory<Row>(found: { data: Row[] | null; error: Error | { message: string } | null }, metaId: string): Row | null {
  if (found.error) throw found.error instanceof Error ? found.error : new Error(found.error.message)
  const rows = found.data ?? []
  if (rows.length > 1) throw new Error(`Plusieurs de tes histoires portent cet identifiant (garde-en une seule, puis réimporte) : ${metaId}`)
  return rows[0] ?? null
}

const packStore: PackStore = {
  find: async (owner, metaId) =>
    existingStory(await supabase.from('stories').select('*').eq('owner_id', owner).eq('content->meta->>id', metaId).limit(2), metaId),
  commit: async (target, content, previous, copiedFrom) => {
    const values = { content, pack_files: target.pack_files, pack_revision: target.pack_revision }
    const query = previous
      ? supabase.from('stories').update(values).eq('id', target.id).eq('updated_at', previous.updated_at)
      : supabase.from('stories').insert({ ...values, id: target.id, owner_id: target.owner_id, visibility: 'private', copied_from: copiedFrom })
    const { data, error } = await query.select('*').single()
    if (error) throw error
    return data
  },
  read: async (id) => {
    const { data, error } = await supabase.from('stories').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    return data
  },
  writePack,
  deletePack,
}

// Storage and Postgres cannot share a transaction. Stage under a fresh UUID, then
// publish the manifest and story together. A lost response requires reconciliation.
export async function publishPack(
  store: PackStore, owner: string, story: unknown, previous: Tables<'stories'> | null,
  paths: string[], stage: (target: PackRow) => Promise<void>, copiedFrom?: string,
): Promise<StoryRow> {
  const target = {
    id: previous?.id ?? crypto.randomUUID(), owner_id: owner,
    pack_revision: crypto.randomUUID(), pack_files: paths,
  }
  let staged = false
  let published: Tables<'stories'>
  try {
    await stage(target)
    staged = true
    published = await store.commit(target, story as Json, previous, copiedFrom)
  } catch (error) {
    // Don't remove a possibly live folder if even the reconciliation read fails.
    const current = staged ? await store.read(target.id) : null
    if (current?.pack_revision !== target.pack_revision) {
      await store.deletePack(target).catch(() => undefined)
      throw error
    }
    published = current
  }
  if (previous) await store.deletePack(previous).catch((error) => console.error('Previous pack cleanup failed', error))
  return asStory(published)
}

export async function importPack(
  store: PackStore,
  owner: string,
  story: Record<string, unknown>,
  files: PackFile[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ row: StoryRow; replaced: boolean }> {
  const metaId = (story.meta as { id: string }).id
  const existing = await store.find(owner, metaId)
  const row = await publishPack(store, owner, story, existing, files.map((f) => f.path),
    (target) => store.writePack(target, story, files, onProgress))
  return { row, replaced: !!existing }
}
