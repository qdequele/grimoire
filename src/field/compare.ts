import type { Entry } from './kit'

export function localEvents(events: Entry[], online: Entry[]) {
  const accepted = new Set(online.map((e) => e.id))
  return events.filter((e) => !accepted.has(e.id))
}
export function enoughSpace(estimate: StorageEstimate, bytes: number) {
  return (
    estimate.quota == null || estimate.usage == null || estimate.quota - estimate.usage >= bytes * 2 + 1_000_000
  )
}
