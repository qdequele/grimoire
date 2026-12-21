import type { Manuscript } from './api'
import type { Book } from './graph'

const prefix = 'grimoire-recovery-'
const key = (m: Manuscript) => prefix + m.owner_id + '/' + m.id

/** Opt-in, tab-scoped copy of the text only. Media and credentials stay out. */
export function keepDraft(m: Manuscript, body: Book) {
  try {
    if (localStorage.getItem('grimoire-account') !== m.owner_id) return false
    sessionStorage.setItem(key(m), JSON.stringify({ body, expires: Date.now() + 8 * 3600_000 }))
    return true
  } catch {
    return false
  }
}

export function readDraft(m: Manuscript): unknown {
  try {
    if (localStorage.getItem('grimoire-account') !== m.owner_id) return
    const raw = sessionStorage.getItem(key(m))
    if (!raw) return
    const copy = JSON.parse(raw)
    if (copy.expires > Date.now() && copy.body?.meta?.id === m.body.meta.id) return copy.body
    sessionStorage.removeItem(key(m))
  } catch {
    /* Blocked storage or malformed content does not block the remote copy. */
  }
}

export function forgetDraft(m: Manuscript) {
  try {
    sessionStorage.removeItem(key(m))
  } catch {
    /* Storage blocked. */
  }
}

export function forgetRecovery(owner: string) {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const name = sessionStorage.key(i)
      if (name?.startsWith(prefix + owner + '/')) sessionStorage.removeItem(name)
    }
  } catch {
    /* Storage blocked. */
  }
}
