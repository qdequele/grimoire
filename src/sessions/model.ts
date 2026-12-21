import type { Projection } from './stage'
import { successLevel } from '@/engine/dice'

export type Phase = 'lobby' | 'live' | 'paused' | 'ended' | 'finished'
export type Point = 'pv' | 'san' | 'chance' | 'pm'
export type Stats = Record<Point, number> & { version: string }
export interface Assignment {
  id: string
  character: string
  nickname: string
  status: 'waiting' | 'paper' | 'active'
  ready: boolean
}
export interface Seat extends Assignment {
  name: string
  online: boolean
  initial?: Stats
  stats: Stats
  skills?: Record<string, number>
  improved?: Record<string, number>
}
export type Audience = 'table' | 'seat' | 'keeper'
export type CheckKind = 'single' | 'group' | 'opposed' | 'san' | 'luck'
export interface Request {
  id: string
  seat: string
  name: string
  batch: string
  audience: Audience
  kind: CheckKind
  label: string
  difficulty: 1 | 2 | 5
  net: number
  goal: number
  consequence: Point
  cost: number
  status: 'pending' | 'resolved' | 'declined' | 'cancelled' | 'expired'
  expires: string
  previous: string | null
  correction: string | null
  answer: {
    result: number
    passed: boolean
    method: 'correction' | 'luck' | 'manual' | 'dice'
    level: ReturnType<typeof successLevel>
    effect: { field: Point; from: number; to: number } | null
  } | null
}
export interface Delivery {
  id: string
  template?: import('@/writing/print').Paper | null
  kind: 'evidence' | 'whisper' | 'vision' | 'role' | 'fact' | 'map' | 'recap'
  title: string
  body: string
  sent: string
  recipient: string | null
  read: string[]
}
export interface Session extends Partial<Projection> {
  display?: string | null
  discoveries?: Record<string, 'found' | 'shared' | 'hidden'>
  pictures?: Record<string, string>
  journal?: { version: number; body: string }
  items?: Array<{ id: string; name: string; description: string | null; condition: string; uses: number | null }>
  documents?: Array<{ id: string; title: string; text: string }>
  tableRolls?: Array<{ id: string; name: string; label: string; kind: string; result: number }>
  id: string
  phase: Phase
  agreement: string
  budget: number
  title: string
  elapsed: number
  serverNow: string
  cursor: string
  inbox?: string
  closeKey?: string
  receipt?: string | null
  party: Array<{ id: string; name: string; occupied: boolean }>
  seats?: Seat[]
  completed?: string[]
  revision?: number
  code?: string
  game?: string
  me?: Assignment
  sheet?: {
    name: string
    occupation: string
    skills?: Record<string, number>
    improved?: Record<string, number>
    characteristics?: Record<string, number>
    stats: Stats
  }
  cards?: Delivery[]
  requestsEnabled?: boolean
  checks?: Request[]
  checkpoint?: {
    scene?: string
    memo?: string
    last?: string
    returning?: string[]
    beat?: { at: number; label: string }
  }
}

export function remainingTime(budget: number, elapsed: number) {
  const rest = budget * 60 - elapsed
  return {
    minutes: Math.ceil(Math.max(0, rest) / 60),
    soon: budget > 0 && rest <= 900,
    overtime: budget > 0 && rest <= 0,
  }
}

export function canRetry(check: Request, all: Request[], serverNow: string) {
  return (
    Date.parse(check.expires) > Date.parse(serverNow) &&
    check.status === 'resolved' &&
    !check.answer?.passed &&
    check.kind === 'single' &&
    !check.previous &&
    check.audience !== 'keeper' &&
    check.cost === 0 &&
    !all.some((r) => r.previous === check.id)
  )
}

/** A tie at the same level goes to the higher skill. A further tie needs a Keeper ruling. */
export function groupResult(check: Request, all: Request[]) {
  const latest = all.filter((r) => r.batch === check.batch && !all.some((x) => x.previous === r.id))
  if (latest.length < 2 || latest.some((r) => !r.answer)) return null
  const scores = { failure: 0, regular: 1, hard: 2, extreme: 3 }
  const passed = latest.filter((r) => r.answer?.passed)
  if (check.kind === 'group') return { count: passed.length, total: latest.length }
  const score = (r: Request) => scores[successLevel(r.answer!.result, r.goal)] * 1000 + r.goal
  passed.sort((a, b) => score(b) - score(a))
  return { winner: passed[0] && (!passed[1] || score(passed[0]) > score(passed[1])) ? passed[0].name : null }
}
