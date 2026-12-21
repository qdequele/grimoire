// Discord receives a message only after a channel test, a per-kind permission,
// a specific preview and a final check against the live delivery source.
export type Kind = 'test' | 'invite' | 'dice' | 'recap' | 'reminder'
export interface Message {
  kind: Kind
  payload: { result?: number; passed?: boolean; body?: string; version?: number; at?: number; code?: string }
}
export interface Job extends Message {
  id: string
  game: string
  lease: string
  credential: string
  channel: string
  lang: string
}

const fake = Deno.env.get('DISCORD_BRIDGE_LOCAL_TEST') === 'true'
const encoder = new TextEncoder()
const localHook = 'https://discord.com/api/webhooks/111111111111111111/' + 'fake'.repeat(16)

export function webhook(raw: string): string {
  const match =
    typeof raw === 'string' &&
    raw.match(/^https:\/\/discord\.com\/api(?:\/v10)?\/webhooks\/([0-9]{15,22})\/([A-Za-z0-9_.-]{40,250})$/)
  if (!match || match[0] !== raw) throw Error('invalid_webhook')
  if (fake) {
    if (raw !== localHook) throw Error('invalid_fixture')
    return 'http://host.docker.internal:4011/webhook'
  }
  if (raw === localHook) throw Error('invalid_webhook')
  return 'https://discord.com/api/v10/webhooks/' + match[1] + '/' + match[2]
}

async function key() {
  const hex = Deno.env.get('DISCORD_BRIDGE_KEY') ?? ''
  if (!/^[\da-f]{64}$/i.test(hex)) throw Error('disabled')
  return await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function seal(raw: string, game: string, channel: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(game + ':' + channel) },
    await key(),
    encoder.encode(raw),
  )
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)))
}
export async function open(job: Job) {
  const bytes = Uint8Array.from(atob(job.credential), (x) => x.charCodeAt(0))
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(job.game + ':' + job.channel) },
    await key(),
    bytes.slice(12),
  )
  return webhook(new TextDecoder().decode(plain))
}

function site() {
  const url = new URL(Deno.env.get('APP_URL') ?? '')
  if (url.protocol !== 'https:' && !(fake && url.hostname === '127.0.0.1')) throw Error('disabled')
  return url.origin
}

export function preview({ kind, payload: p }: Message, lang: string) {
  const en = lang === 'en'
  switch (kind) {
    case 'test':
      return en ? 'Grimoire · Channel test.' : 'Grimoire · Essai du salon.'
    case 'invite':
      return (en ? 'Grimoire · Join the lobby\n' : 'Grimoire · Rejoindre la séance\n') + site() + '/join/' + p.code
    case 'dice':
      return (
        'Grimoire · D100 · ' +
        p.result +
        ' · ' +
        (p.passed ? (en ? 'Success' : 'Réussite') : en ? 'Failure' : 'Échec')
      )
    case 'recap':
      return (en ? 'Grimoire · Approved recap' : 'Grimoire · Résumé approuvé') + ' v' + p.version + '\n' + p.body
    case 'reminder':
      return (
        (en ? 'Grimoire · Next session' : 'Grimoire · Prochaine séance') +
        ' · ' +
        new Date(p.at! * 1000).toISOString().slice(0, 16).replace('T', ' ') +
        ' UTC'
      )
    default:
      throw Error('invalid_source')
  }
}

export async function fetchHook(url: string, content?: string) {
  const init: RequestInit = { signal: AbortSignal.timeout(6000), redirect: 'error' }
  if (content !== undefined) {
    if (!content || content.length > 2000) throw Error('invalid_message')
    init.method = 'POST'
    init.headers = { 'content-type': 'application/json' }
    // Suppress embeds and all mentions, including in an author-edited recap.
    init.body = JSON.stringify({ content, allowed_mentions: { parse: [] }, flags: 4 })
  }
  return await fetch(url + (content === undefined ? '' : '?wait=true'), init)
}

export async function identify(res: Response): Promise<string> {
  if (!res.ok) throw Error('invalid_webhook')
  const info = await res.json()
  if (info.type !== 1 || typeof info.channel_id !== 'string' || !/^\d{15,22}$/.test(info.channel_id))
    throw Error('invalid_webhook')
  return info.channel_id
}

export async function refusal(response: Response) {
  if (response.status === 429) {
    const body = await response.json().catch(() => ({}))
    const seconds = Math.max(Number(response.headers.get('Retry-After') ?? 0), Number(body.retry_after ?? 0))
    if (!Number.isFinite(seconds) || seconds > 86400) return { state: 'failed' }
    return { state: 'waiting', delay: Math.ceil(seconds || 60) }
  }
  await response.body?.cancel()
  if ([401, 403, 404].includes(response.status)) return { state: 'revoked' }
  return { state: response.status >= 500 ? 'waiting' : 'failed' }
}
