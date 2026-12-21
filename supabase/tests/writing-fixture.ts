import type { Json } from '../../src/lib/database.types'
import type { Manuscript } from '../../src/writing/api'
import { keeper, uuid } from './table-fixture.ts'

export async function manuscript() {
  const { db, id: owner } = await keeper()
  const id = uuid()
  const run = async (action: string, data: Record<string, unknown> = {}) => {
    const { data: result } = await db
      .rpc('workshop', { p_action: action, p_data: { id, ...data } as Json })
      .throwOnError()
    return result as unknown as Manuscript
  }
  const m = await run('new', { act: 'First', scene: 'Station', title: 'Night Train', origin: 'existing' })
  const publish = async (current: Manuscript) => {
    const revision = uuid()
    const file = `${owner}/${m.target}/${revision}/story.json`
    const { error } = await db.storage
      .from('story-packs')
      .upload(file, JSON.stringify(current.body), { contentType: 'application/json' })
    if (error) throw error
    const input = { revision, version: current.version, files: [] }
    return { current: await run('publish', input), input }
  }
  return { db, owner, id, m, run, publish }
}
