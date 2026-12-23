// What the keeper sends investigators during a game: private messages and roll requests
// (table_messages and roll_requests, own rows under RLS). Players read them on their link.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { asRoll, type Roll } from '@/companion/rolls'
import { supabase } from '@/lib/supabase'
import type { Difficulty } from './authored'

export const inboxKeys = {
  game: (gameId: string) => ['table-inbox', gameId] as const,
}

export interface SentRequest { id: string; characterId: string; subject: string; difficulty: Difficulty; roll: Roll | null }

export function useTableInbox(gameId: string, open: boolean) {
  return useQuery({
    queryKey: inboxKeys.game(gameId),
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const [messages, requests] = await Promise.all([
        supabase.from('table_messages').select('id, character_id, title, body, read_at, created_at')
          .eq('game_id', gameId).order('created_at', { ascending: false }).limit(50).throwOnError(),
        supabase.from('roll_requests').select('id, character_id, subject, difficulty, roll')
          .eq('game_id', gameId).order('created_at', { ascending: false }).limit(30).throwOnError(),
      ])
      return {
        messages: messages.data,
        requests: requests.data.map((r): SentRequest => ({
          id: r.id, characterId: r.character_id, subject: r.subject,
          difficulty: r.difficulty === 5 ? 5 : r.difficulty === 2 ? 2 : 1, roll: asRoll(r.roll),
        })),
      }
    },
  })
}

function useInboxWrite<T>(gameId: string, run: (input: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: run, onSettled: () => qc.invalidateQueries({ queryKey: inboxKeys.game(gameId) }) })
}

export const useSendMessage = (gameId: string) =>
  useInboxWrite(gameId, async (m: { characterIds: string[]; title: string; body: string }) =>
    supabase.from('table_messages')
      .insert(m.characterIds.map((id) => ({ game_id: gameId, character_id: id, title: m.title.trim(), body: m.body.trim() })))
      .throwOnError())

export const useWithdrawMessage = (gameId: string) =>
  useInboxWrite(gameId, async (id: string) => supabase.from('table_messages').delete().eq('id', id).throwOnError())

export interface AskRoll {
  targets: Array<{ characterId: string; target: number }>
  subject: string
  difficulty: Difficulty
  net: number
  lossOk: string
  lossFail: string
  note: string
}
export const useAskRoll = (gameId: string) =>
  useInboxWrite(gameId, async ({ targets, subject, difficulty, net, lossOk, lossFail, note }: AskRoll) =>
    supabase.from('roll_requests')
      .insert(targets.map(({ characterId, target }) => ({
        game_id: gameId, character_id: characterId, subject, target, difficulty,
        net: subject === 'san' ? 0 : net, loss_ok: lossOk.trim(), loss_fail: lossFail.trim(), note: note.trim(),
      })))
      .throwOnError())

export const useCancelRequest = (gameId: string) =>
  useInboxWrite(gameId, async (id: string) => supabase.from('roll_requests').delete().eq('id', id).throwOnError())
