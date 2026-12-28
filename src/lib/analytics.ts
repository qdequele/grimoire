import { publicPage } from '@/tools/pages'
import { discoverySource } from './discovery'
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

// The SDK also nests the same fields under initial_ and session_entry_ aliases.
const RAW_SOURCE = /^(?:\$?(?:initial|session_entry)_)?\$?(?:utm_.*|referrer|referring_domain|search_keyword|gclid|msclkid|fbclid|dclid|gbraid|wbraid)$/i

function scrub(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value)
  if (Array.isArray(value)) return value.map(scrub)
  // Plain objects only: a Date stays a Date.
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !RAW_SOURCE.test(key))
      .map(([k, v]) => [k, scrub(v)]))
  }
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
    save_referrer: false,
    store_google: false,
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

// The first public page in this document supplies the breakdown for subsequent
// signups and games. PostHog uses memory only, so a reload starts a new visit.
export function publicView(path: string, lang: string) {
  if (!posthog.__loaded) return
  if (!posthog.get_property('entry_page')) {
    const { channel, provider } = discoverySource(document.referrer, window.location.search)
    posthog.register({ entry_page: path, entry_language: lang, discovery_channel: channel, discovery_provider: provider })
    track('public_visit')
  }
  track('public_page_viewed', { page: path, language: lang })
}

export function publicAction(action: 'roll' | 'generate' | 'print' | 'download' | 'keeper_preview' | 'map_preview') {
  if (!posthog.__loaded) return
  const page = publicPage(window.location.pathname)
  if (page) track('public_action', { page: page.path, language: page.lang, action })
}
