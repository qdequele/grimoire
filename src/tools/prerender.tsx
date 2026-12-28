// Build-time entry (scripts/prerender.mjs builds it for Node): renders each public page to HTML,
// so search engines and link previews get the real page instead of an empty SPA shell. The browser
// then renders the same page over it (createRoot, not hydration: the two may differ, e.g. a draft
// kept in localStorage).
import { renderToString } from 'react-dom/server'
import { Route, Routes, StaticRouter } from 'react-router'
import { LandingPage } from '@/landing/LandingPage'
import { LEGAL_PATHS, type LegalKind } from '@/legal/paths'
import { LegalPage } from '@/legal/LegalPage'
import { HOME, publicPages, SITE } from './pages'
import { toolRoutes } from './routes'
import { preloadStory, STORY_METAS } from './scenarios/stories'

export { publicPages, SITE }

export async function render(path: string): Promise<string> {
  await Promise.all(STORY_METAS.map((m) => preloadStory(m.id)))
  return renderToString(
    <StaticRouter location={path}>
      <Routes>
        {(['fr', 'en'] as const).map((lang) => <Route key={lang} path={HOME[lang]} element={<LandingPage lang={lang} />} />)}
        {(Object.keys(LEGAL_PATHS) as LegalKind[]).flatMap((kind) =>
          (['fr', 'en'] as const).map((lang) => <Route key={kind + lang} path={LEGAL_PATHS[kind][lang]} element={<LegalPage kind={kind} lang={lang} />} />),
        )}
        {toolRoutes.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
      </Routes>
    </StaticRouter>,
  )
}

export { headTags } from './usePublicHead'
