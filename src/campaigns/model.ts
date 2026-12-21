import type { CharacterData } from '@/characters/character'
import type { Phase, Stats } from '@/sessions/model'

export interface Campaign {
  id: string
  title: string
  name: string
  group: string
  version: number
}
export interface Member {
  id: string
  name: string
  character: string | null
  investigator: string | null
  left: string | null
  archived: CharacterData | null
  replaced: string | null
}
export type Kind = 'person' | 'place' | 'lead' | 'consequence' | 'clock'
export interface Thread {
  id: string
  kind: Kind
  visibility: 'private' | 'group'
  title: string
  body: string
  closed: boolean
  progress: number
}
export interface Edition {
  id: string
  version: number
  body: string
}
export interface Evening {
  id: string
  date: string
  end: string | null
  elapsed: number
  phase: Phase
  recap: Edition | null
}
export interface Chapter {
  id: string
  played: boolean
  story: string
  title: string
  campaign: string | null
  position: number | null
  updated: string
  end: string | null
  party: Array<{ id: string; name: string }>
  sessions: Evening[]
}
export interface History {
  campaigns: Campaign[]
  members: Member[]
  games: Chapter[]
  threads: Thread[]
  preparations: Array<{ id: string; title: string }>
  target?: string | null
}
export interface PastSeat {
  id: string
  name: string
  character: string
  initial?: Stats
  stats: Stats
  sheet: CharacterData
  updated: string
}
export interface Review {
  id: string
  game: string
  date: string
  title: string
  phase: Phase
  target: string | null
  checkpoint: {
    memo?: string
    scene: string
    unfinished?: string[]
    leads?: string[]
    requests?: string[]
    seats: PastSeat[]
    elapsed: number
  }
  private: string
  group: string
  version: number
  editions: Array<Edition & { created: string; links: Array<{ token: string; expires: string }> }>
}
export interface SharedRecap {
  body: string
  date: string
  expires: string
}
export type ChangeKind = 'wound' | 'recovery' | 'san' | 'skill' | 'possession' | 'bond'
export interface Development {
  id: string
  character: string
  at: string
  kind: ChangeKind | 'correction'
  label: string
  before: CharacterData
  after: CharacterData
  current: boolean
  reverses: string | null
  corrected: boolean
}
