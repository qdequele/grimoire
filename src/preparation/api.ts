import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useAuth } from '@/auth/auth'
import { characterKeys } from '@/characters/api'
import { portraitPhoto } from '@/characters/pregens/portrait'
import { pregenData } from '@/characters/pregens/pregens'
import { gameKeys } from '@/games/api'
import type { Json } from '@/lib/database.types'
import { supabase, type Tables } from '@/lib/supabase'
import type { Lang } from '@/settings/lang'
import { draftSchema, pregenFor, type Draft } from './model'

export type Preparation = Omit<Tables<'keeper_preparations'>, 'draft'> & { draft: Draft }
const table = 'keeper_preparations'
export const preparationKeys = {
  open: [table, 'open'] as const,
  one: (column: 'game_id', owner?: string, id?: string) => [table, column, owner, id] as const,
}

export function useOpenPreparations() {
  const { session } = useAuth()
  const owner = session?.user.id
  return useQuery({
    queryKey: [...preparationKeys.open, owner],
    staleTime: 0,
    enabled: !!owner,
    queryFn: async () => {
      const { data } = await supabase.from(table).select('id, story_id, revision, story:stories(title)')
        .is('game_id', null).order('updated_at', { ascending: false }).throwOnError()
      return data
    },
  })
}

/** The party and notes kept for this story until a game starts from them. */
export function useOpenPreparation(storyId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: [...preparationKeys.open, session?.user.id, storyId],
    enabled: !!session && !!storyId,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Preparation | null> => {
      const { data } = await supabase.from(table).select().eq('story_id', storyId!).is('game_id', null).maybeSingle().throwOnError()
      return data ? { ...data, draft: draftSchema.parse(data.draft) } : null
    },
  })
}

/** Only the authenticated app fetches these rows. Never attach them to a game payload. */
export function usePreparation(column: 'game_id', id?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: preparationKeys.one(column, session?.user.id, id),
    enabled: !!session && !!id,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Preparation | null> => {
      const { data } = await supabase.from(table).select().eq(column, id!).maybeSingle().throwOnError()
      return data ? { ...data, draft: draftSchema.parse(data.draft) } : null
    },
  })
}

/** Keeps a draft for this story: a new row, or the open one if nobody else changed it. */
async function keep(storyId: string, draft: Draft, open?: Preparation | null): Promise<{ id: string; revision: number }> {
  if (open) {
    const saved = await saveDraft(open.id, open.revision, draft)
    if (!saved) throw new Error('preparation_changed')
    return { id: open.id, revision: saved.revision }
  }
  const { data, error } = await supabase.from(table).insert({ story_id: storyId, draft }).select('id, revision').single()
  if (data) return data
  // Another tab opened one for this story meanwhile.
  throw error.code === '23505' ? new Error('preparation_changed') : error
}

interface Kept { storyId: string; draft: Draft; open?: Preparation | null }

export function useKeepPreparation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ storyId, draft, open }: Kept) => keep(storyId, draft, open),
    onSettled: () => client.invalidateQueries({ queryKey: preparationKeys.open }),
  })
}

export function useDiscardPreparation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, revision }: Pick<Preparation, 'id' | 'revision'>) => {
      await supabase.from(table).delete().eq('id', id).eq('revision', revision)
        .is('game_id', null).select('id').single().throwOnError()
    },
    onSettled: () => client.invalidateQueries({ queryKey: preparationKeys.open }),
  })
}

/** Returns null when someone else has already saved or launched the draft. */
export async function saveDraft(id: string, revision: number, draft: Draft, unconfirmed?: Draft) {
  const { data } = await supabase.from(table).update({ draft }).eq('id', id)
    .eq('revision', revision).is('game_id', null).select('revision').maybeSingle().throwOnError()
  if (data) return { draft, revision: data.revision }

  // The previous PATCH might have committed before its response was lost.
  // JSONB reorders object keys. Compare structurally before accepting its revision.
  const { data: remote } = await supabase.from(table).select('revision, draft').eq('id', id)
    .is('game_id', null).maybeSingle().throwOnError()
  if (!remote) return null
  for (const attempted of [draft, unconfirmed]) {
    if (attempted && replaceEqualDeep(attempted, remote.draft) === attempted) {
      return { draft: attempted, revision: remote.revision }
    }
  }
  return null
}

/** Keeps the draft, then starts the game from it in one transaction (ready-made investigators are copied). */
export function useLaunch() {
  const client = useQueryClient()
  // The draft kept for a launch whose answer never came. The game may have started: trying again with
  // the same choices must ask about that same draft (the server answers its game), not start another.
  const kept = useRef<{ for: string; id: string; revision: number } | null>(null)
  return useMutation({
    mutationFn: async ({ storyId, draft, open, lang }: Kept & { lang: Lang }) => {
      const pregens: Record<string, Json> = {}
      await Promise.all(draft.party.map(async (seat) => {
        const p = pregenFor(seat)
        if (p) pregens[seat] = { data: pregenData(p, lang) as unknown as Json, photo: await portraitPhoto(p.id) }
      }))
      const choices = JSON.stringify([storyId, draft])
      if (kept.current?.for !== choices) kept.current = { for: choices, ...await keep(storyId, draft, open) }
      const { id, revision } = kept.current
      const { data } = await supabase.rpc('start_prepared_game', {
        p_id: id, p_revision: revision, p_pregens: pregens, p_story_updated_at: draft.storyUpdatedAt,
      }).throwOnError()
      return data
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: preparationKeys.open })
      void client.invalidateQueries({ queryKey: gameKeys.all })
      void client.invalidateQueries({ queryKey: characterKeys.all })
    },
  })
}
