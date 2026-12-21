import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/auth/auth'
import { currentSkills } from '@/characters/character'
import { gameKeys } from '@/games/api'
import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { refreshView, type Snapshot } from './sync'
import { offset } from './stage'
import type { Session } from './model'

export type Identity = { game: string } | { code: string; device: string }
export interface Room {
  identity: Identity
  session: Session
  keeper: boolean
  busy: boolean
  act: (action: string, input?: Record<string, unknown>) => Promise<boolean>
  refresh: () => void
}

export function deviceFor(code: string, replace = false) {
  const name = 'grimoire-device-' + code
  try {
    const saved = localStorage.getItem(name)
    if (!replace && saved) return saved
    const id = crypto.randomUUID()
    localStorage.setItem(name, id)
    return id
  } catch {
    // A private browser may disallow storage. Its grant lasts for this tab.
    return crypto.randomUUID()
  }
}

async function exchange(identity: Identity, action: string, payload: Record<string, unknown>) {
  const start = Date.now()
  const args = { p_action: action, p_data: payload as Json }
  const together = ['board', 'stage', 'journal', 'picture', 'discovery'].includes(action)
  const query = together
    ? supabase.rpc('play_together', {
        p_session: String(payload.session),
        ...args,
        ...('code' in identity ? { p_code: identity.code, p_device: identity.device } : {}),
      })
    : 'game' in identity
      ? supabase.rpc('keeper_session', { p_game: identity.game, ...args })
      : supabase.rpc('seat_session', { p_code: identity.code, p_device: identity.device, ...args })
  const { data } = await query.throwOnError()
  const snapshot = data as unknown as Session | null
  if (!snapshot) return null
  return playable({ ...snapshot, offset: offset(start, Date.now(), snapshot.serverNow) })
}

function playable(snapshot: Snapshot<Session> | null) {
  if (!snapshot) return null
  const merge = <T extends { skills?: Record<string, number>; improved?: Record<string, number> }>(entry: T) =>
    entry.improved && Object.keys(entry.improved).length
      ? { ...entry, skills: currentSkills(entry.skills, entry.improved) }
      : entry
  return { ...snapshot, seats: snapshot.seats?.map(merge), sheet: snapshot.sheet && merge(snapshot.sheet) }
}

/** Hints are untrusted and carry no state. A full authorized read on wake,
 * reconnect and a periodic poll also recover a missed notification. */
export function useStageHints(topic: string | undefined, refresh: () => unknown) {
  useEffect(() => {
    if (!topic) return
    let pending: ReturnType<typeof setTimeout> | null = null
    const request = () => {
      if (!pending)
        pending = setTimeout(() => {
          pending = null
          void refresh()
        }, 150)
    }
    const channel = supabase
      .channel('companion:' + topic)
      .on('broadcast', { event: 'sync' }, request)
      .subscribe()
    window.addEventListener('pageshow', request)
    return () => {
      if (pending) clearTimeout(pending)
      window.removeEventListener('pageshow', request)
      void supabase.removeChannel(channel)
    }
  }, [topic, refresh])
}

export function useSession(identity: Identity, open: boolean) {
  const { session: auth } = useAuth()
  const qc = useQueryClient()
  const keeper = 'game' in identity
  // Never use a device credential in a shared query key or a URL.
  const [instance] = useState(() => crypto.randomUUID())
  const key = ['evening', keeper ? auth?.user.id : instance, keeper ? identity.game : identity.code]
  const last = useRef<{ op: string; data: string } | null>(null)
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      playable(await refreshView<Session>(identity, qc.getQueryData<Snapshot<Session>>(key), signal)),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) => {
      if (['seat_revoked', 'invalid_invite', 'missing_game'].includes(q.state.error?.message ?? '')) return false
      if (q.state.error) return 6000
      if (!q.state.data || ['ended', 'finished'].includes(q.state.data.phase)) return open ? 6000 : false
      return open ? 1600 : 3800
    },
  })
  const denied = ['seat_revoked', 'invalid_invite', 'missing_game', '22P02'].includes(query.error?.message ?? '')
  useStageHints(denied ? undefined : query.data?.topic, query.refetch)
  useStageHints(denied ? undefined : query.data?.inbox, query.refetch)
  const mutation = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ action, input }: { action: string; input: Record<string, unknown> }) => {
      const current = query.data
      const data = JSON.stringify([action, input, current?.id])
      const op = last.current?.data === data ? last.current.op : crypto.randomUUID()
      last.current = { op, data }
      return exchange(identity, action, { session: current?.id, revision: current?.revision, ...input, op })
    },
    onSuccess: async (data, { action }) => {
      last.current = null
      await qc.cancelQueries({ queryKey: key })
      qc.setQueryData(key, data)
      if (keeper && action === 'finish') void qc.invalidateQueries({ queryKey: gameKeys.all })
    },
    onError: () => {
      void query.refetch()
    },
  })
  const act: Room['act'] = async (action, input = {}) => {
    if (mutation.isPending || denied || query.isPaused || !navigator.onLine) return false
    try {
      await mutation.mutateAsync({ action, input })
      return true
    } catch {
      return false
    }
  }
  const refresh = () => {
    void query.refetch()
  }
  const busy = mutation.isPending || query.isPaused
  const room: Room | null =
    !denied && query.data ? { identity, session: query.data, act, keeper, refresh, busy } : null
  return {
    room,
    act,
    busy,
    refresh,
    denied,
    error: mutation.error?.message,
    stale: query.isError || query.isPaused,
    loading: query.isPending,
  }
}
