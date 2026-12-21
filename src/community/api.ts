import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { useLedger } from '@/campaigns/api'
import type { Publication } from './discovery'

type State = 'submitted' | 'changes' | 'approved' | 'published' | 'withdrawn' | 'removed'
interface Listing {
  id: string
  title: string
  state: State
  credit: string
}
export interface Catalog {
  open: boolean
  admin: boolean
  staff: boolean
  policy: string
  publications: Publication[]
  mine: Array<Listing & { decision: string | null; edition: string }>
  eligible: Array<{ id: string; num: number; title: string }>
  queue: null | {
    works: Array<Listing & { mine: boolean; access: string; license: string; attested: string }>
    reports: Array<{
      id: string
      listing: string
      review: string | null
      kind: 'report' | 'appeal' | 'rights'
      reason: string
      created: string
    }>
    reviews: Array<{
      id: string
      listing: string
      body: string
      spoiler: boolean
      version: number
      state: 'submitted' | 'visible'
    }>
  }
  target?: string
}
export type Preview = { body: Json; proof: string }

export async function community<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.rpc('community', { p_action: action, p_data: payload as Json }).throwOnError()
  if (!data) throw Error('missing_listing')
  return data as T
}

export function useCatalog() {
  return useLedger<Catalog>(['catalog'], (action = 'list', data = {}) => community<Catalog>(action, data))
}

export type Shelf = ReturnType<typeof useCatalog>

type PlayerFeedback = {
  state: 'new' | 'submitted' | 'visible' | 'removed' | 'withdrawn'
  scope?: string
  body?: string
  spoiler?: boolean
  version?: number
}

export function usePlayedReview(session: string, seat: string, code: string, device: string) {
  return useLedger<PlayerFeedback | null>(
    ['played-review', session, seat],
    async (action = 'get', input = {}) => {
      const { data } = await supabase
        .rpc('played_review', { p_code: code, p_device: device, p_action: action, p_data: input as Json })
        .throwOnError()
      return data as PlayerFeedback | null
    },
  )
}
