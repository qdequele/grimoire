import { afterEach, beforeEach } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import { keeper, service, uuid } from './table-fixture.ts'
import { manuscript } from './writing-fixture.ts'

type Db = Awaited<ReturnType<typeof keeper>>['db']
interface Status {
  open: boolean
  admin: boolean
  proof: string
  target: string
  body: unknown
  publications: Array<{ id: string; played: boolean; reviews: Array<{ body: string | null; id: string }> }>
  mine: Array<{ id: string; state: string }>
  queue: {
    reports: Array<{ id: string }>
    reviews: Array<{ body: string; id: string; listing: string; version: number }>
  } | null
}
export const catalog = async (db: Db, p_action = 'list', data: Record<string, unknown> = {}) =>
  (
    await db
      .rpc('community', {
        p_action,
        p_data: { op: uuid(), ...data } as Json,
      })
      .throwOnError()
  ).data as unknown as Status
export let moderator: Db
let moderatorId: string | undefined
export const configure = (enabled: boolean) =>
  catalog(moderator, 'configure', {
    enabled,
    accept: true,
    policy: 'Triage within two days. Remove unsafe content immediately.',
  })
beforeEach(async () => {
  const { db, id } = await keeper()
  await service.from('profiles').update({ is_admin: true }).eq('id', id).throwOnError()
  moderator = db
  moderatorId = id
  await configure(false)
})
afterEach(async () => {
  if (!moderatorId) return
  try {
    await configure(false)
  } finally {
    await service.from('profiles').update({ is_admin: false }).eq('id', moderatorId).throwOnError()
    moderatorId = undefined
  }
})

export async function submission() {
  const { db, m, run, publish } = await manuscript()
  const body = {
    ...m.body,
    meta: {
      ...m.body.meta,
      summary: 'At midnight, the ticket office moves.',
      era: '1930',
      duration: '3 h',
      players: { min: 1, max: 4 },
      contentWarnings: ['Ghosts'],
    },
    overview: { secret: 'The office is the train itself. Test version ' + uuid().slice(0, 7) },
  }
  const saved = await run('save', { body, version: m.version })
  const { current } = await publish(saved)
  const data = {
    edition: current.editions[0].id,
    credit: 'A. Storyteller',
    license: 'personal-play',
    access: 'Text, no sound required',
    level: 'some',
    tone: 'gothic',
  }
  return { db, run, current, data, publish, body }
}
