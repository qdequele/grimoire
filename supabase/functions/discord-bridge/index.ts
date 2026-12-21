import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import type { Database, Json } from '../_shared/database.types.ts'
import { fetchHook, identify, open, preview, refusal, seal, webhook, type Message, type Job } from './channel.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })
const fail = (status: number) => reply({ error: 'delivery_unavailable' }, status)
const url = Deno.env.get('SUPABASE_URL')!
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient<Database>(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
const active = Deno.env.get('DISCORD_BRIDGE_ENABLED') === 'true'

type Data = Record<string, unknown>
interface Status {
  connected: boolean
  binding?: string
  channel?: string
  verified?: boolean
  permissions?: string[]
  jobs?: Json[]
  options?: Array<Message & { proof: string; due: string; created: string }>
}

async function rpc<T>(action: string, actor?: string, game?: string, data: Data = {}) {
  const { data: result, error } = await db.rpc('discord_delivery', {
    p_action: action,
    p_actor: actor,
    p_game: game,
    p_data: data as Json,
  })
  if (error) throw Error('delivery_unavailable')
  return result as T
}

async function dispatch(actor?: string, game?: string) {
  const job = await rpc<Job | null>('claim', actor, game)
  if (!job) return false
  const guard = { id: job.id, lease: job.lease }
  let posting = false
  const deliver = async () => {
    const hook = await open(job)
    const info = await fetchHook(hook)
    if (!info.ok) return refusal(info)
    if ((await identify(info)) !== job.channel) return { state: 'revoked' }
    const content = preview(job, job.lang)
    if (!(await rpc<boolean>('check', undefined, undefined, guard))) return null
    posting = true
    const response = await fetchHook(hook, content)
    if (!response.ok) return refusal(response)
    await response.body?.cancel()
    return { state: 'delivered' }
  }
  const outcome = await deliver().catch(() => ({ state: posting ? 'unknown' : 'waiting' }))
  if (outcome) await rpc('complete', undefined, undefined, { ...guard, ...outcome })
  return true
}

function present(status: Status, lang: string) {
  return {
    ...status,
    active,
    options: active
      ? status.options?.map((item) => ({
          kind: item.kind,
          proof: item.proof,
          due: item.due,
          created: item.created,
          preview: preview(item, lang),
        }))
      : [],
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return fail(405)
  // Never send upstream responses, provider addresses, request bodies or raw
  // error strings to logs, job status or callers.
  try {
    const auth = req.headers.get('Authorization')
    const raw = await req.text()
    if (raw.length > 12000) return fail(413)
    const input = JSON.parse(raw)
    const action = input.action
    if (action === 'drain') {
      if (!active || auth !== 'Bearer ' + service) return fail(403)
      return reply({ processed: await dispatch() })
    }
    const token = auth?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return fail(401)
    const {
      data: { user },
    } = await db.auth.getUser(token)
    if (!user) return fail(401)
    const actor = user.id
    const game = input.game
    if (typeof game !== 'string' || game.length !== 36) return fail(400)
    const lang = input.lang === 'en' ? 'en' : 'fr'
    const status = () => rpc<Status>('status', actor, game)
    const before = await status()
    if (action === 'status') return reply(present(before, lang))
    const binding = input.binding
    if (action === 'disconnect' || action === 'cancel')
      return reply(present(await rpc<Status>(action, actor, game, { binding, id: input.id }), lang))
    if (!active) return fail(503)
    switch (action) {
      case 'bind': {
        if (before.connected || input.authorized !== true) return fail(409)
        const channel = await identify(await fetchHook(webhook(input.webhook)))
        const credential = await seal(input.webhook, game, channel)
        await rpc('bind', actor, game, { channel, credential })
        break
      }
      case 'permissions':
        await rpc('permissions', actor, game, { binding, permissions: input.permissions })
        break
      case 'enqueue': {
        const approved = before.options?.find((x) => x.proof === input.proof)
        if (!approved || input.confirm !== true || preview(approved, lang) !== input.preview) return fail(409)
        await rpc('enqueue', actor, game, { binding, proof: approved.proof, lang })
        await dispatch(actor, game)
        break
      }
      case 'retry':
        await dispatch(actor, game)
        break
      default:
        return fail(400)
    }
    return reply(present(await status(), lang))
  } catch {
    return fail(400)
  }
})
