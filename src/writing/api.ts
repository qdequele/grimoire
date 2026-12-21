import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/database.types'
import {
  copyPackFiles,
  deletePack,
  downloadPack,
  writePack,
  writeStoryJson,
  type PackRow,
} from '@/stories/packStorage'
import { editableStory, readPack } from '@/stories/pack'
import { graphSchema, type Book } from './graph'

export interface Manuscript {
  id: string
  owner_id: string
  story_id: string | null
  target: string
  origin: 'original' | 'existing' | 'community'
  provenance: { origin: string; source?: string; author?: string; license?: string }
  body: Book
  version: number
  pack_revision: string | null
  pack_files: string[]
  editions: Array<{ id: string; num: number; title: string; created: string }>
}
export interface Outline {
  id: string
  title: string
  updated: string
  origin: Manuscript['origin']
  story: string | null
}

export const writingKey = ['manuscripts'] as const
export function useOutlines() {
  const { session } = useAuth()
  return useQuery({
    queryKey: [...writingKey, session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data } = await supabase.rpc('workshop', { p_action: 'list' }).throwOnError()
      return data as unknown as Outline[]
    },
  })
}

export async function workshop(action: string, payload: Record<string, unknown>) {
  const { data } = await supabase.rpc('workshop', { p_action: action, p_data: payload as Json }).throwOnError()
  const draft = data as unknown as Manuscript
  // Preserve fields the forms do not edit. Never save a sanitized projection
  // over the original imported pack.
  if (
    draft &&
    (!editableStory(draft.body) ||
      (draft.body.investigation && !graphSchema.safeParse(draft.body.investigation).success))
  )
    throw new Error('invalid_pack')
  return draft
}

export function asPack(m: Manuscript): PackRow {
  return { id: m.target, owner_id: m.owner_id, pack_revision: m.pack_revision, pack_files: m.pack_files }
}

export async function exportManuscript(m: Manuscript, body: Book) {
  const blob = await downloadPack(
    { ...asPack(m), content: body },
    {
      format: 'grimoire-provenance/1',
      ...m.provenance,
      documents: body.investigation?.props
        .filter((p) => p.credit?.trim())
        .map(({ handout, credit }) => ({ handout, credit })),
    },
  )
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = body.meta.id + '.zip'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function validateBook(book: Book) {
  return readPack([{ path: 'story.json', data: new TextEncoder().encode(JSON.stringify(book)) }])
}

/** Stage files before switching the playable revision. A dropped response
 * never authorizes deleting a potentially published folder. */
export async function stage(m: Manuscript, file?: File) {
  const revision = crypto.randomUUID()
  const asset = file ? await prepareImage(file) : undefined
  const files = asset ? [...m.pack_files, asset.path] : m.pack_files
  const target = { ...asPack(m), pack_revision: revision, pack_files: files }
  try {
    await copyPackFiles(asPack(m), target)
    if (asset) await writePack(target, m.body, [asset])
    else await writeStoryJson(target, m.body)
  } catch (e) {
    await deletePack(target).catch(() => {})
    throw e
  }
  const input = { id: m.id, version: m.version, revision, files, path: asset?.path }
  try {
    const next = await workshop(asset ? 'media' : 'publish', input)
    if (m.pack_revision) await deletePack(asPack(m)).catch(() => {})
    return next
  } catch (error) {
    const latest = await workshop('get', { id: m.id }).catch(() => null)
    if (latest?.pack_revision === revision) return latest
    if (latest && (latest.version !== m.version || (error as Error).message === 'source_changed')) {
      await deletePack(target).catch(() => {})
    }
    throw error
  }
}

// Decode and re-encode user-selected images before upload. This removes
// embedded GPS data and original filenames from new handouts.
async function prepareImage(file: File) {
  const limit = 12 * 1024 * 1024
  if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > limit)
    throw Error('invalid_image')
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width * bitmap.height > 16_000_000 || bitmap.width > 8192 || bitmap.height > 8192)
      throw Error('invalid_image')
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('invalid_image')
    ctx.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92))
    if (!blob || blob.size > limit || !['image/png', 'image/webp'].includes(blob.type))
      throw Error('invalid_image')
    const path = 'images/' + crypto.randomUUID() + '.' + blob.type.slice(6)
    return { path, type: blob.type, data: new Uint8Array(await blob.arrayBuffer()) }
  } finally {
    bitmap.close()
  }
}
