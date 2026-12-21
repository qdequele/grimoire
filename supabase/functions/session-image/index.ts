// Reauthorize every view. The transient object path is never part of a URL
// returned to the browser. The browser displays a revocable in-memory blob.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { cleanPicture } from './clean.ts'
import type { Database } from '../_shared/database.types.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'",
}
const denied = () => new Response(null, { status: 404, headers })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return denied()
  try {
    const { card, code, device } = await req.json()
    if (typeof card !== 'string') return denied()
    const url = Deno.env.get('SUPABASE_URL')!
    const admin = createClient<Database>(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    let actor: string | undefined
    if (!code && !device) {
      const db = createClient<Database>(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      })
      const { data } = await db.auth.getUser()
      if (!data.user) return denied()
      actor = data.user.id
    } else if (typeof code !== 'string' || typeof device !== 'string') return denied()
    const { data: path } = await admin.rpc('session_image', {
      p_card: card,
      p_actor: actor,
      p_code: code,
      p_device: device,
    })
    if (!path) return denied()
    const { data } = await admin.storage.from('story-packs').download(path)
    if (!data || !['image/png', 'image/jpeg', 'image/webp'].includes(data.type) || data.size > 12 * 1024 * 1024)
      return denied()
    const image = cleanPicture(new Uint8Array(await data.arrayBuffer()), data.type)
    return new Response(image, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } })
  } catch {
    return denied()
  }
})
