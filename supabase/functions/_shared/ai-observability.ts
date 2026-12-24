// PostHog AI Observability for the Claude calls the Edge Functions make: one `$ai_generation` event
// per call, sent with PostHog's capture API (no SDK: the calls use `client.beta.messages`, which the
// PostHog wrapper doesn't cover).
//
// Each Claude call is its own trace (a single question and its answer). `sessionId` groups the calls
// that belong together (the calls of one story creation, the batches of one import); null for the
// one-shot calls. The person is the Supabase user id, the same distinct id the browser identifies with.
//
// Never in the way of the call: nothing here throws, and the send is not awaited (the runtime
// finishes it after the response, through EdgeRuntime.waitUntil when it exists).
//
// Env (supabase/functions/.env locally, `supabase secrets set` in production):
//   POSTHOG_PROJECT_TOKEN, POSTHOG_HOST  where the events go. Unset: no capture.
//   POSTHOG_AI_CAPTURE_CONTENT           'true' adds the prompts and the answers to the events. For local
//                                        debugging only: the privacy policy says they are never sent
//                                        (manuscripts, imported book pages, players' investigators).

type Block = { type: string; text?: string; source?: unknown }
type Content = string | Block[]

export type GenerationMessage = {
  model: string
  stop_reason?: string | null
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
  content: Array<{ type: string; text?: string }>
}

export type Generation = {
  /** The Supabase user id. */
  distinctId: string
  /** The call's name in AI Observability, e.g. `narrate`. */
  name: string
  /** Groups related traces; null when the workload is a single call. */
  sessionId: string | null
  model: string
  system?: Content
  messages: Array<{ role: string; content: Content }>
  maxTokens?: number
  /** Date.now() just before the call. */
  startedAt: number
  /** The finished answer. */
  message?: GenerationMessage
  /** An answer cut short (the keeper stopped it): what was read from the stream. */
  partial?: { text: string; input: number; output: number }
  error?: unknown
  stream?: boolean
}

const token = Deno.env.get('POSTHOG_PROJECT_TOKEN')
const host = Deno.env.get('POSTHOG_HOST')?.replace(/\/+$/, '')
const privacyMode = Deno.env.get('POSTHOG_AI_CAPTURE_CONTENT') !== 'true'
// Local stacks run on http://, hosted projects on https://.
const production = (Deno.env.get('SUPABASE_URL') ?? '').startsWith('https://')
if (!(token && host) && !production) {
  for (const name of ['POSTHOG_PROJECT_TOKEN', 'POSTHOG_HOST']) {
    if (!Deno.env.get(name)) {
      console.warn(`${name} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${name} is configured`)
    }
  }
}

// A whole event stays well under PostHog's size limit even with a long manuscript in it.
const MAX_TEXT = 100_000
const clip = (text: string) => (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + '… [truncated]' : text)

/** Text stays, images (base64 pages) are named but never sent. */
const content = (value: Content): unknown =>
  typeof value === 'string'
    ? clip(value)
    : value.map((b) =>
        b.type === 'text' ? { type: 'text', text: clip(b.text ?? '') } : b.type === 'image' ? { type: 'image', media_type: (b.source as { media_type?: string } | undefined)?.media_type, omitted: true } : { type: b.type },
      )

const errorInfo = (e: unknown) => {
  const status = (e as { status?: unknown } | null)?.status
  return {
    message: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    status: typeof status === 'number' ? status : undefined,
  }
}

/** Record one Claude call. Call it after the answer (or the failure) is in; it returns at once. */
export function captureGeneration(g: Generation): void {
  if (!token || !host) return
  try {
    const failed = g.error !== undefined
    const usage = g.message?.usage
    const text = g.message ? g.message.content.flatMap((b) => (b.type === 'text' && b.text ? [b.text] : [])).join('') : (g.partial?.text ?? '')
    const system = g.system === undefined ? [] : [{ role: 'system', content: content(g.system) }]
    const err = failed ? errorInfo(g.error) : undefined
    const properties: Record<string, unknown> = {
      distinct_id: g.distinctId,
      $ai_trace_id: crypto.randomUUID(),
      $ai_session_id: g.sessionId,
      $ai_span_name: g.name,
      $ai_provider: 'anthropic',
      $ai_model: g.message?.model ?? g.model,
      $ai_input_tokens: usage?.input_tokens ?? g.partial?.input ?? 0,
      $ai_output_tokens: usage?.output_tokens ?? g.partial?.output ?? 0,
      $ai_cache_read_input_tokens: usage?.cache_read_input_tokens ?? 0,
      $ai_cache_creation_input_tokens: usage?.cache_creation_input_tokens ?? 0,
      $ai_latency: (Date.now() - g.startedAt) / 1000,
      $ai_max_tokens: g.maxTokens,
      $ai_stream: g.stream ?? false,
      $ai_stop_reason: g.message?.stop_reason ?? undefined,
      $ai_is_error: failed,
      $ai_http_status: err?.status,
    }
    if (privacyMode) {
      if (err) properties.$ai_error = err.message.split(':')[0]
    } else {
      properties.$ai_input = [...system, ...g.messages.map((m) => ({ role: m.role, content: content(m.content) }))]
      properties.$ai_output_choices = text ? [{ role: 'assistant', content: clip(text) }] : []
      if (err) properties.$ai_error = err.message
    }
    const send = fetch(`${host}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: token, event: '$ai_generation', properties }),
      signal: AbortSignal.timeout(3000),
    })
      .then((r) => r.body?.cancel())
      .catch(() => {})
    ;(globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(send)
  } catch {
    /* observability never breaks the call */
  }
}
