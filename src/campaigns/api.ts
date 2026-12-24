// A campaign is a named list of games. Each game keeps a recap for the group and the keeper's own notes.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import { gameKeys } from '@/games/api'
import { track } from '@/lib/analytics'
import { supabase } from '@/lib/supabase'

const key = ['campaigns'] as const

export interface CampaignGame {
  id: string
  title: string | null
  campaignId: string | null
  recap: string
  keeperNotes: string
  finishedAt: string | null
  createdAt: string
  updatedAt: string
}

export function useCampaigns() {
  const { session } = useAuth()
  return useQuery({
    queryKey: [...key, session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const [campaigns, games] = await Promise.all([
        supabase.from('campaigns').select('id, title').order('created_at', { ascending: false }).throwOnError(),
        supabase.from('games')
          .select('id, campaign_id, recap, keeper_notes, finished_at, created_at, updated_at, story:stories(title)')
          .order('created_at').throwOnError(),
      ])
      return {
        campaigns: campaigns.data,
        games: games.data.map((g): CampaignGame => ({
          id: g.id, title: g.story?.title ?? null, campaignId: g.campaign_id, recap: g.recap, keeperNotes: g.keeper_notes,
          finishedAt: g.finished_at, createdAt: g.created_at, updatedAt: g.updated_at,
        })),
      }
    },
  })
}

function useWrite<T, R>(run: (input: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key })
      void qc.invalidateQueries({ queryKey: gameKeys.all })
    },
  })
}

export const useCreateCampaign = () =>
  useWrite(async (title: string) => {
    const id = (await supabase.from('campaigns').insert({ title: title.trim() }).select('id').single().throwOnError()).data.id
    track('campaign_created', { campaign_id: id })
    return id
  })

/** Its games stay: they only leave the campaign. */
export const useDeleteCampaign = () =>
  useWrite(async (id: string) => { await supabase.from('campaigns').delete().eq('id', id).throwOnError() })

type GamePatch = { id: string; campaign_id?: string | null; recap?: string; keeper_notes?: string; finished_at?: string | null }
export const useEditGame = () =>
  useWrite(async ({ id, ...patch }: GamePatch) => { await supabase.from('games').update(patch).eq('id', id).select('id').single().throwOnError() })
