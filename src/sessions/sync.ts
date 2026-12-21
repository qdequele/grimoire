import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { offset, type Projection } from './stage'
import type { Identity } from './api'
import type { Session } from './model'

type Markers = { cursor: string; versions: Record<string, string> }
export type Snapshot<T> = T & { markers?: Markers }
interface Delta {
  view: Record<string, unknown>
  cursor: string
  versions?: Record<string, string>
  same?: boolean
  retain?: string[]
}

/** Build a replacement, preserving only keys re-authorized in this reply.
 * A missing local section (e.g. cache eviction) needs a fresh full read. */
export function reconcile<T>(previous: Snapshot<T> | undefined, delta: Delta): Snapshot<T> | undefined {
  if (delta.same) {
    if (previous?.markers?.cursor !== delta.cursor) return
    return { ...previous, ...delta.view }
  }
  const view = { ...delta.view }
  for (const name of delta.retain ?? []) {
    if (
      !previous ||
      !Object.hasOwn(previous, name) ||
      !delta.versions?.[name] ||
      previous.markers?.versions[name] !== delta.versions[name]
    )
      return
    view[name] = previous[name as keyof T]
  }
  return { ...view, markers: { cursor: delta.cursor, versions: delta.versions ?? {} } } as Snapshot<T>
}

export async function refreshView<T extends Session | Projection>(
  identity: Identity | { display: string },
  previous: Snapshot<T> | null | undefined,
  signal: AbortSignal,
) {
  const start = Date.now()
  async function read(since?: Markers) {
    const { data } = await supabase
      .rpc('session_updates', {
        p_identity: identity as Json,
        p_since: since ?? {},
      })
      .abortSignal(signal)
      .throwOnError()
    return data as unknown as Delta | null
  }
  const reply = await read(previous?.markers)
  if (!reply) return null
  let snapshot = reconcile<T>(previous ?? undefined, reply)
  if (!snapshot) {
    const full = await read()
    if (!full) return null
    snapshot = reconcile<T>(undefined, full)
    if (!snapshot) throw new Error('incomplete_snapshot')
  }
  return { ...snapshot, offset: offset(start, Date.now(), snapshot.serverNow) }
}
