import type { LegacyState } from '@/play/host'
import type { GameState } from './api'

/** A browser copy may be newer than the account only on the same base.
 * An approved offline scene or edition must win even if the device clock leads. */
export function chooseGameCopy(account: GameState, local?: LegacyState): LegacyState | undefined {
  const saved = account.legacy
  if (!local || !local.scen || (local.playRevision ?? 0) !== (account.playRevision ?? 0)) return saved
  return !saved || Number(local.savedAt ?? 0) > Number(saved.savedAt ?? 0) ? local : saved
}

export interface GameSave {
  state: GameState
  removed: string[]
}

export interface SaveNotice {
  local: string
  remote?: string
  retry?: () => void
}

interface Writer {
  revision: number
  save: (snapshot: GameSave, revision: number, op: string) => Promise<number>
  confirmed: (revision: number) => void
  failed: (scene: string, retry?: () => void) => void
}

/** Allow one request in flight. A lost response retries the same operation
 * before advancing the queued snapshot. A divergent account stops the queue. */
export function gameWriter({ revision, save, confirmed, failed }: Writer) {
  let pending: GameSave | undefined
  let sending: { snapshot: GameSave; op: string } | undefined
  let running = false
  let conflict = false

  const drain = async () => {
    if (running || conflict) return
    running = true
    try {
      while (sending || pending) {
        if (!sending && pending) {
          sending = { snapshot: pending, op: crypto.randomUUID() }
          pending = undefined
        }
        if (!sending) break
        const { snapshot, op } = sending
        try {
          revision = await save(snapshot, revision, op)
        } catch (e) {
          conflict = (e as { message?: string })?.message === 'game_changed'
          failed(snapshot.state.scene, conflict ? undefined : () => void drain())
          return
        }
        sending = undefined
        confirmed(revision)
      }
    } finally {
      running = false
    }
  }

  return {
    revision: () => revision,
    conflicted: () => conflict,
    enqueue: (snapshot: GameSave) => {
      if (conflict) return
      pending = snapshot
      void drain()
    },
    retry: () => void drain(),
  }
}
