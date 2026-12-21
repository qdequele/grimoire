import { currentSkills, type LastingChange } from '@/characters/character'
import type { T } from '@/i18n/t'
import type { Characteristic } from '@/rules/d100'
import { offlineStory } from './paper'
import { enoughSpace } from './compare'
import type { GameRow } from '@/games/api'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/database.types'
import { readStory, type KeeperStory } from '@/preparation/story'
import { packFolder } from '@/stories/packStorage'
import type { Stats } from '@/sessions/model'

export type Entry = { id: string; at: string; kind: 'scene' | 'roll' | 'note'; body: string }
export interface Summary {
  pinned: boolean
  version: string
  edition: string | null
  scene: string
  memo?: string
  notes: Record<string, string>
  party: Array<{
    name: string
    occupation?: string
    characteristics?: Partial<Record<Characteristic, number>> | null
    skills?: Record<string, number>
    continuity?: LastingChange[]
    improved?: Record<string, number>
    points: Stats
  }>
  shared: Array<{ title: string; body: string }>
  history: Entry[]
}
export interface Stamp {
  saved: number
  until: number
  revision: number
}
export type Kit = Summary & { story: KeeperStory; assets: Array<{ path: string; data: string }> }
export interface Opened {
  kit: Kit
  events: Entry[]
  replace: (next: Entry[]) => Promise<void>
}
interface Vault {
  hasKits: (owner: string) => Promise<boolean>
  info: (owner: string, id: string) => Promise<Stamp | null>
  save: (owner: string, id: string, passphrase: string, kit: Kit) => Promise<void>
  openKit: (owner: string, id: string, passphrase: string) => Promise<Opened>
  remove: (owner: string, id: string, stamp: Stamp) => Promise<void>
  expire: (owner: string) => Promise<void>
}
export async function vault(): Promise<Vault> {
  const module = new URL('/field/vault.js', window.location.origin).href
  return import(/* @vite-ignore */ module)
}

export async function fieldwork(id: string, events?: Entry[], version?: string, adopt = false) {
  const { data } = await supabase
    .rpc('fieldwork', {
      p_game: id,
      p_action: events ? 'import' : 'get',
      p_data: { events, version, adopt } as Json,
    })
    .throwOnError()
  const summary = data as unknown as Summary
  return { ...summary, party: summary.party.map((p) => ({ ...p, skills: currentSkills(p.skills, p.improved) })) }
}
export interface Comparison {
  title: string
  version: string
  removed: string[]
  choices: string[]
  available: boolean
}
export async function compareEdition(game: string, version?: string, replace?: Record<string, string>) {
  const { data } = await supabase
    .rpc('adopt_edition', { p_game: game, p_version: version, p_replace: replace })
    .throwOnError()
  return data as unknown as Comparison
}
async function setupShell() {
  if (!('serviceWorker' in navigator) || !('indexedDB' in window) || !crypto.subtle)
    throw new Error('incompatible')
  const reg = await navigator.serviceWorker.register('/field/sw.js', { scope: '/field/' })
  const worker = reg.installing ?? reg.waiting ?? reg.active
  if (!worker) throw new Error('incomplete')
  if (worker.state !== 'activated')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('incomplete')), 20000)
      const update = () => {
        if (worker.state !== 'activated' && worker.state !== 'redundant') return
        worker.removeEventListener('statechange', update)
        clearTimeout(timer)
        if (worker.state === 'activated') resolve()
        else reject(new Error('incomplete'))
      }
      worker.addEventListener('statechange', update)
      update()
    })
  for (const name of ['index.html', 'desk.js', 'paper.css', 'vault.js']) {
    if (!(await caches.match('/field/' + name))) throw new Error('incomplete')
  }
}

const sizeLimit = 24 * 1024 * 1024
function inline(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('asset'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(blob)
  })
}
/** Use a positive projection of the edition. Exclude credentials, device
 * identifiers, screen state, original upload URLs, and inactive pack files. */
export async function prepareKit(game: GameRow, summary: Summary, chosen: string[], t: T) {
  const pack = game.story
  const story = readStory(pack?.content)
  if (!story || !pack || !summary.pinned || summary.edition !== pack.pack_revision)
    throw new Error('game_changed')
  await setupShell()
  const estimate = (await navigator.storage?.estimate?.()) ?? {}
  if (!enoughSpace(estimate, JSON.stringify(story).length * 2)) throw new Error('space')
  let total = 0
  const assets: Kit['assets'] = []
  for (const path of chosen) {
    if (
      !pack.pack_files.includes(path) ||
      !/^images\/[\w./-]+\.(png|jpe?g|webp)$/i.test(path) ||
      path.includes('..')
    )
      throw new Error('asset')
    const { data } = await supabase.storage.from('story-packs').download(packFolder(pack) + '/' + path)
    if (!data?.size || !['image/png', 'image/webp', 'image/jpeg'].includes(data.type)) throw new Error('asset')
    // A nonempty response can still be an interrupted or mislabeled file.
    if (data.size + total > sizeLimit) throw new Error('space')
    try {
      const bitmap = await createImageBitmap(data)
      bitmap.close()
    } catch {
      throw new Error('asset')
    }
    total += data.size
    if (total > sizeLimit || !enoughSpace(estimate, total * 2)) throw new Error('space')
    assets.push({ path, data: await inline(data) })
  }
  const text = JSON.stringify({ ...summary, story: offlineStory(t, story) }, (_key, value) =>
    typeof value === 'string' ? value.replace(/https?:\/\/[^\s]+/gi, '[…]') : value,
  )
  if (!enoughSpace(estimate, text.length * 2 + total * 2)) throw new Error('space')
  const current = await fieldwork(game.id)
  if (current.version !== summary.version) throw new Error('game_changed')
  return { ...JSON.parse(text), assets } as Kit
}
