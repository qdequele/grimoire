import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { isPrivatePage, startAnalytics } from './lib/analytics'
import { preloadStory } from './tools/scenarios/stories'

// Without a token (local development, tests) the app runs without PostHog.
const posthogToken = (import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN as string | undefined)?.trim()
if (posthogToken && !isPrivatePage(window.location.pathname)) {
  startAnalytics(posthogToken, import.meta.env.VITE_PUBLIC_POSTHOG_HOST as string | undefined)
}

// A scenario page opened directly (prerendered HTML, a link from a search): its story first, so the
// page renders whole at once instead of flashing a loading state over the static HTML. Only a head
// start: if the story's file doesn't arrive, the app must still start (the page then says so and
// offers to try again, ScenarioPage).
const scenario = /^\/scenarios\/([\w-]+)\/?$/.exec(window.location.pathname)
if (scenario) await preloadStory(scenario[1]).catch(() => undefined)

// The router takes over the static page's metadata along with its body.
document.head.querySelectorAll('[data-public-head]').forEach((node) => node.remove())
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
