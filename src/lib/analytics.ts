import posthog, { type CaptureResult } from 'posthog-js'

// Pages opened with a secret link (a player's phone, the ambiance screen), and the sign-in approval of
// a chat app: nothing is measured there. The address itself gives access, and players have no account.
const PRIVATE_PAGES = /^\/(?:t|screen|screen-preview|oauth)(?:\/|$)/

export const isPrivatePage = (pathname: string): boolean => PRIVATE_PAGES.test(pathname)

/** Addresses in any text lose their query and hash (sign-in codes), and secret links their token. */
export const scrubText = (text: string): string =>
  text
    .replace(/(https?:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/g, '$1')
    .replace(/\/(t|screen)\/[^\s/?#"'<>]+/g, '/$1/…')

function scrub(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value)
  if (Array.isArray(value)) return value.map(scrub)
  // Plain objects only: a Date stays a Date.
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)]))
  return value
}

/** Every event goes through here before it leaves the browser. */
export function beforeSend(event: CaptureResult | null, pathname: string = window.location.pathname): CaptureResult | null {
  if (!event || isPrivatePage(pathname)) return null
  return {
    ...event,
    properties: scrub(event.properties) as CaptureResult['properties'],
    ...(event.$set ? { $set: scrub(event.$set) as CaptureResult['$set'] } : {}),
    ...(event.$set_once ? { $set_once: scrub(event.$set_once) as CaptureResult['$set_once'] } : {}),
  }
}

/**
 * Starts PostHog: page views, the events sent with `track`, and errors. Nothing is stored on the
 * device (no cookie), and clicks, typed text and screens are never recorded. The privacy policy
 * (src/legal/privacy.ts) says so: change both together.
 */
export function startAnalytics(token: string, host: string | undefined): void {
  posthog.init(token, {
    api_host: host,
    ui_host: 'https://eu.posthog.com',
    defaults: '2026-01-30',
    persistence: 'memory',
    autocapture: false,
    rageclick: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    // No remote configuration: a switch in PostHog's settings can't turn on more than this.
    advanced_disable_flags: true,
    capture_exceptions: true,
    before_send: (event) => beforeSend(event),
  })
}

/**
 * Records a product event. A no-op when PostHog isn't started (no token, see main.tsx). Properties are
 * ids, counts and kinds: never an e-mail, a name or anything the keeper typed.
 */
export function track(event: string, properties?: Record<string, string | number | boolean | null>): void {
  if (!posthog.__loaded) return
  posthog.capture(event, properties)
}
