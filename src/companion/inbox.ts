// What the keeper sends one investigator: private messages, and rolls to make. Read and answered
// through the link's token; the `inbox` hint on the link's topic only says to read it again.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { currentT } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { companionKeys } from './api'
import { asRoll, isLoss, parseSubject, type Roll } from './rolls'

export interface PrivateMessage { id: string; title: string; body: string; read: boolean; createdAt: string }
export interface RollRequest {
  id: string
  /** As `game_rolls.subject`. */
  subject: string
  target: number
  net: number
  /** 1 regular, 2 hard, 5 extreme: what the roll must reach. */
  difficulty: 1 | 2 | 5
  note: string
  lossOk: string
  lossFail: string
}
export interface Inbox { messages: PrivateMessage[]; requests: RollRequest[] }

const objects = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : 0)

export function asInbox(raw: unknown): Inbox {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    messages: objects(r.messages).filter((m) => typeof m.id === 'string').map((m) => ({
      id: m.id as string, title: str(m.title), body: str(m.body), read: m.read === true, createdAt: str(m.createdAt),
    })),
    requests: objects(r.requests).filter((q) => typeof q.id === 'string' && parseSubject(str(q.subject))).map((q) => ({
      id: q.id as string,
      subject: str(q.subject),
      target: int(q.target),
      net: int(q.net),
      difficulty: q.difficulty === 5 ? 5 : q.difficulty === 2 ? 2 : 1,
      note: str(q.note),
      lossOk: isLoss(str(q.lossOk)) ? str(q.lossOk) : '0',
      lossFail: isLoss(str(q.lossFail)) ? str(q.lossFail) : '0',
    })),
  }
}

/** Whether a roll reaches what the keeper asked: a regular, hard or extreme success. */
export function meets(roll: Roll, difficulty: RollRequest['difficulty']): boolean {
  if (roll.kind !== 'check') return false
  const rank = { failure: 0, regular: 1, hard: 2, extreme: 3 }[roll.level]
  return rank >= (difficulty === 5 ? 3 : difficulty)
}

export function useInbox(token: string, characterId: string) {
  return useQuery({
    queryKey: companionKeys.inbox(token, characterId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('companion_inbox', { p_token: token, p_character: characterId })
      if (error) throw error
      return asInbox(data)
    },
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
}

export function useReadMessage(token: string, characterId: string) {
  const qc = useQueryClient()
  const key = companionKeys.inbox(token, characterId)
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('companion_read_message', { p_token: token, p_message: id })
      if (error) throw error
    },
    onMutate: (id) => {
      const box = qc.getQueryData<Inbox>(key)
      if (box) qc.setQueryData<Inbox>(key, { ...box, messages: box.messages.map((m) => (m.id === id ? { ...m, read: true } : m)) })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Makes the roll the keeper asked for. The server rolls once: a retry gets the same dice back. */
export function useAnswerRequest(token: string, characterId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string): Promise<Roll> => {
      const { data, error } = await supabase.rpc('companion_answer_request', { p_token: token, p_request: id })
      if (error) throw error
      const roll = asRoll(data)
      if (!roll) throw new Error('bad roll')
      return roll
    },
    onError: (e: { message?: string }) => {
      const t = currentT()
      toast.error(e.message === 'request_gone' ? t('Le gardien a retiré cette demande.') : t('Connexion impossible. Réessaie.'))
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: companionKeys.inbox(token, characterId) })
      // A SAN roll also changed the sheet.
      void qc.invalidateQueries({ queryKey: companionKeys.one(token) })
    },
  })
}
