import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import { supabase } from '@/lib/supabase'
import { characterKeys } from '@/characters/api'
import { preparationKeys } from '@/preparation/api'
import type { Json } from '@/lib/database.types'
import type { History, Review } from './model'
import type { Meeting } from './calendar'

type Data = Record<string, unknown>
type Call<T> = (action?: string, payload?: Data) => Promise<T>
export type Write<T> = (action: string, data?: Data) => Promise<T | null>

/** Retries of the same unconfirmed operation reuse its key. A later edit
 * never inherits this key. No queued mutations when the computer is offline. */
export function useLedger<T>(key: readonly unknown[], call: Call<T>) {
  const { session } = useAuth()
  const qc = useQueryClient()
  const queryKey = [...key, session?.user.id]
  const read = useQuery({ queryKey, queryFn: () => call(), retry: false, gcTime: 0, refetchOnWindowFocus: false })
  const last = useRef<{ input: string; op: string } | null>(null)
  const write = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ action, data }: { action: string; data: Data }) => {
      const input = JSON.stringify([key, action, data])
      if (last.current?.input !== input) last.current = { input, op: crypto.randomUUID() }
      return call(action, { ...data, op: last.current.op })
    },
    onSuccess: async (result, { action }) => {
      last.current = null
      await qc.cancelQueries({ queryKey })
      qc.setQueryData(queryKey, result)
      if (action === 'prepare') void qc.invalidateQueries({ queryKey: preparationKeys.open })
      if (['develop', 'copy'].includes(action)) void qc.invalidateQueries({ queryKey: characterKeys.all })
    },
  })
  const run: Write<T> = async (action, data = {}) => {
    if (write.isPending) return null
    try {
      return await write.mutateAsync({ action, data })
    } catch {
      return null
    }
  }
  return {
    value: read.data,
    pending: read.isPending,
    busy: write.isPending,
    error: write.error?.message ?? read.error?.message,
    refresh: () => {
      write.reset()
      void read.refetch()
    },
    run,
  }
}

export function useChronicle(id?: string) {
  return useLedger<History>(['campaigns', id], async (action = 'get', data = {}) => {
    const { data: result } = await supabase
      .rpc('chronicle', { p_action: action, p_data: { id, ...data } as Json })
      .throwOnError()
    return result as unknown as History
  })
}
export function useReview(id: string) {
  return useLedger<Review>(['review', id], async (action = 'get', data = {}) => {
    const { data: result } = await supabase
      .rpc('recap_review', { p_session: id, p_action: action, p_data: data as Json })
      .throwOnError()
    return result as unknown as Review
  })
}
export function useSchedule(id: string) {
  return useLedger<Meeting[]>(['meetings', id], async (action = 'list', data = {}) => {
    const { data: result } = await supabase
      .rpc('schedule_evening', { p_campaign: id, p_action: action, p_data: data as Json })
      .throwOnError()
    return result as unknown as Meeting[]
  })
}
