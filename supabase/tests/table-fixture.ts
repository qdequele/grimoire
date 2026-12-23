import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../src/lib/database.types'

const api = process.env.SUPABASE_URL!
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(api).hostname)) {
  throw new Error('These tests create accounts. Use a disposable local Supabase stack.')
}
const key = process.env.SUPABASE_ANON_KEY!
export const client = (k = key) => createClient<Database>(api, k, { auth: { persistSession: false } })
export const service = client(process.env.SUPABASE_SERVICE_ROLE_KEY!)
export const uuid = () => crypto.randomUUID()
export async function keeper() {
  const db = client()
  const { data, error } = await db.auth.signUp({
    email: `seat-${uuid()}@example.com`,
    password: 'a-local-test-account',
  })
  if (!data.user || error) throw error
  return { db, id: data.user.id }
}

export async function table(prepare?: (db: ReturnType<typeof client>, owner: string) => Promise<string>) {
  const { db, id } = await keeper()
  const stranger = await keeper()
  const anon = client()
  const { data: story } = prepare
    ? { data: { id: await prepare(db, id) } }
    : await db.from('stories').select('id').eq('visibility', 'marketplace').limit(1).single().throwOnError()
  const { data: people } = await db
    .from('characters')
    .insert(
      ['Alice', 'Brian'].map((name) => ({
        data: { name, san: 55, luck: 62, hp: 11, skills: { listen: 65 }, creation: { note: 'hidden-creation' } },
      })),
    )
    .select('id')
    .throwOnError()
  const { data: game } = await db
    .from('games')
    .insert({
      story_id: story.id,
      state: {
        scene: 'opening',
        party: people.map((c) => ({ characterId: c.id })),
        legacy: { secret: 'never-share' },
      },
    })
    .select('id')
    .single()
    .throwOnError()
  return { db, id, stranger, anon, game, story, people }
}
