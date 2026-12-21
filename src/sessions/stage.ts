import type { Phase } from './model'
import type { MapDoc } from '@/maps/kit/model'

export type NoteKind = 'hypothesis' | 'fact' | 'person' | 'place' | 'evidence'
export interface BoardItem {
  id: string
  version: number
  title: string
  kind: NoteKind
  note: string
  x: number
  y: number
  linked: string | null
  mine: boolean
  undo: boolean
}
export interface Zone {
  id: string
  title: string
  note: string
  tiles: string[]
}
export interface Stage {
  revision: number
  scene: string
  until: number | null
  rooms: Zone[]
  pointer: { room: string; x: number; y: number; player?: boolean } | null
  music: string[]
  musicAt: string | null
  speaker: boolean
  cue: string | null
  cueAt: string | null
  board: BoardItem[]
}
export interface Projection {
  stage: Stage
  phase: Phase
  elapsed: number
  serverNow: string
  topic: string
  offset?: number
}
export interface Crop {
  x: number
  y: number
  w: number
  h: number
}
export function previewMap(map: Pick<MapDoc, 'ground' | 'secret'>, rect: Crop) {
  const { x, y, w, h } = rect
  if (
    ![x, y, w, h].every(Number.isInteger) ||
    x < 0 ||
    y < 0 ||
    w < 1 ||
    h < 1 ||
    y + h > map.ground.length ||
    x + w > 48 ||
    y + h > 36 ||
    map.ground.some((r) => r.length < x + w)
  )
    return []
  return map.ground
    .slice(y, y + h)
    .map((line, row) =>
      Array.from(line.slice(x, x + w), (tile, col) =>
        map.secret?.[row + y]?.[x + col] === 'x'
          ? ' '
          : tile === 's'
            ? '#'
            : '#.dw~"=:+'.includes(tile)
              ? tile
              : ' ',
      ).join(''),
    )
}

export function remaining(until: number | null, elapsed: number) {
  if (until === null) return ''
  const left = Math.max(0, until - elapsed)
  return [Math.floor(left / 60), left % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

export function offset(start: number, end: number, server: string) {
  return Date.parse(server) - (start + end) / 2
}
export const effectFile: Record<string, string> = {
  'door-creak': 'creak1',
  'door-open': 'dooropen-1',
  'door-slam': 'doorclose-2',
  latch: 'metallatch',
  footsteps: 'footstep01',
  knocking: 'impactwood-heavy-002',
  thunder: 'tonnerre-1',
  'wolf-howl': 'loup-1',
  owl: 'chouette-1',
  'dog-bark': 'chien',
}

// A four-column board expands into eight columns as it fills. Use percentages
// so adding a new item never rewrites another player's chosen position.
const firstSlots = [
  [2, 2],
  [5, 5],
  [0, 5],
  [5, 0],
  [7, 2],
  [2, 7],
  [0, 0],
  [7, 7],
  [5, 2],
  [2, 5],
  [7, 5],
  [2, 0],
  [5, 7],
  [0, 2],
  [7, 0],
  [0, 7],
]
const allSlots = [...firstSlots, ...Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)])]
export function nextPin(rows: Pick<BoardItem, 'x' | 'y'>[]) {
  let best = { x: 50, y: 50 }
  let clearance = -1
  for (const [col, row] of allSlots) {
    const x = 1 + 14 * col,
      y = 1 + 14 * row
    const distance = rows.reduce((n, r) => Math.min(n, Math.max(Math.abs(r.x - x), Math.abs(r.y - y))), Infinity)
    if (distance >= (rows.length < 16 ? 28 : 14)) return { x, y }
    if (distance > clearance) {
      best = { x, y }
      clearance = distance
    }
  }
  return best
}

export function boardSpace(rows: Pick<BoardItem, 'x' | 'y'>[]) {
  const spread =
    rows.length > 16 ||
    rows.some((a, i) => rows.slice(i + 1).some((b) => Math.abs(a.x - b.x) < 27 && Math.abs(a.y - b.y) < 27))
  return spread ? { width: 1280, height: 840 } : { width: 720, height: 464 }
}
