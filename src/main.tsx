import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import posthog from 'posthog-js'
import { PostHogProvider } from '@posthog/react'
import './index.css'
import App from './App'
import { preloadStory } from './tools/scenarios/stories'

// Read the public project token without a fallback: when it is missing, PostHog stays uninitialized
// and the app runs without it (loudly in dev, silently in production).
const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim()

if (posthogToken) {
  posthog.init(posthogToken, {
    api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
    defaults: '2026-01-30',
    capture_exceptions: true,
    // Structured logs (posthog.logger) only: console autocapture stays off so the app's own console output is not exported.
    logs: {
      serviceName: 'grimoire-web',
      environment: import.meta.env.MODE,
    },
  })
} else if (import.meta.env.DEV) {
  console.error(
    'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
  )
}

const app = <App />

// A scenario page opened directly (prerendered HTML, a link from a search): its story first, so the
// page renders whole at once instead of flashing a loading state over the static HTML. Only a head
// start: if the story's file doesn't arrive, the app must still start (the page then says so and
// offers to try again, ScenarioPage).
const scenario = /^\/scenarios\/([\w-]+)\/?$/.exec(window.location.pathname)
if (scenario) await preloadStory(scenario[1]).catch(() => undefined)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {posthogToken ? <PostHogProvider client={posthog}>{app}</PostHogProvider> : app}
  </StrictMode>,
)
