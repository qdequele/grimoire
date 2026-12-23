import posthog from 'posthog-js'

/** Capture a product event. A no-op until PostHog is initialised (no token configured). */
export function track(event: string, properties?: Record<string, unknown>) {
  if (!posthog.__loaded) return
  posthog.capture(event, properties)
}

/**
 * Send a structured log line to PostHog Logs through the dedicated posthog.logger (not the console).
 * A no-op until PostHog is initialised. Keep attributes to ids and counts: no user text, no secrets.
 */
export function log(level: 'info' | 'warn' | 'error', message: string, attributes?: Parameters<typeof posthog.logger.info>[1]) {
  if (!posthog.__loaded) return
  posthog.logger[level](message, attributes)
}
