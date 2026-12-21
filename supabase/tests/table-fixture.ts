import { createClient } from '@supabase/supabase-js'
import type { Database, Json } from '../../src/lib/database.types'
import type { Session } from '../../src/sessions/model'

const api = process.env.SUPABASE_URL!
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(api).hostname)) {
  throw new Error('These tests create accounts and configure moderation. Use a disposable local Supabase stack.')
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
  const host = async (action = 'view', input: Record<string, unknown> = {}): Promise<Session> => {
    const closeKey = ['end', 'finish'].includes(action) ? (await host()).closeKey : undefined
    const { data } = await db
      .rpc('keeper_session', {
        p_game: game.id,
        p_action: action,
        p_data: { op: uuid(), session: current?.id, revision: current?.revision, closeKey, ...input } as Json,
      })
      .throwOnError()
    return data as unknown as Session
  }
  let current: Session | undefined
  current = await host('open', { agreement: 'Pause at any time.' })
  const code = current.code!
  const seat = async (device: string, action = 'view', input: Record<string, unknown> = {}, invite = code) => {
    const { data } = await anon
      .rpc('seat_session', {
        p_code: invite,
        p_device: device,
        p_action: action,
        p_data: { op: uuid(), ...input } as Json,
      })
      .throwOnError()
    return data as unknown as Session
  }
  const claim = async (device: string, index = 0) => {
    const request = await seat(device, 'claim', { nickname: 'Reader', character: people[index].id })
    const grant = request.me!.id
    current = await host('approve', { seat: grant })
    return grant
  }
  const begin = async () => {
    current = await host('start')
    return current
  }
  return { db, id, stranger, anon, game, story, people, code, host, seat, claim, begin, session: current.id }
}
