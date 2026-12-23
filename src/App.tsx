import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  isRouteErrorResponse,
  Navigate,
  RouterProvider,
  useLocation,
  useParams,
  type ClientOnErrorFunction,
} from 'react-router'
import posthog from 'posthog-js'
import { log } from '@/lib/analytics'
import { AppLayout, RequireAuth } from '@/AppLayout'
import { AtelierPage } from '@/atelier/AtelierPage'
import { AuthProvider } from '@/auth/auth'
import { LoginPage } from '@/auth/LoginPage'
import { OAuthConsentPage } from '@/auth/OAuthConsentPage'
import { CharacterSheetPage } from '@/characters/CharacterSheetPage'
import { CharactersPage } from '@/characters/CharactersPage'
import { PlayersPage } from '@/characters/PlayersPage'
import { PregensPage } from '@/characters/pregens/PregensPage'
import { ItemsPage } from '@/items/ItemsPage'
import { CharacterWizardPage } from '@/characters/wizard/CharacterWizardPage'
import { Toaster } from '@/components/ui/sonner'
import { Spinner } from '@/components/ui/spinner'
import { CompanionLayout } from '@/companion/CompanionLayout'
import { NewInvestigatorPage } from '@/companion/NewInvestigatorPage'
import { Notebook } from '@/companion/Notebook'
import { PickPage } from '@/companion/PickPage'
import { DiceTab } from '@/companion/Dice'
import { ItemsTab } from '@/companion/ItemsTab'
import { ProfileTab, SheetPage, SheetTab } from '@/companion/SheetPage'
import { FeedbackInboxPage } from '@/feedback/FeedbackInboxPage'
import { ScreenPage } from '@/screen/ScreenPage'
import { HomePage } from '@/home/HomePage'
import { ImportPage } from '@/import/ImportPage'
import { LegalPage } from '@/legal/LegalPage'
import { LEGAL_PATHS, type LegalKind } from '@/legal/paths'
import { LibraryPage, MyStoriesPage } from '@/stories/StoryLists'
import { StoryPage } from '@/stories/StoryPage'
import { CreateStoryPage } from '@/stories/create/CreateStoryPage'
import { MapsPage } from '@/maps/MapsPage'
import { SettingsPage } from '@/settings/SettingsPage'
import { Section } from '@/theme/Section'
import { toolRoutes } from '@/tools/routes'

/** Old addresses (bookmarks, links in tests) → their place in the new menu, query string kept. */
function Moved({ to }: { to: string }) {
  return <Navigate to={{ pathname: to, search: useLocation().search }} replace />
}

// Load the game and its private guide together on entry. Once a game is
// open, looking up a clue never needs another application chunk.
const GamePage = lazy(() => import('@/games/GamePage').then((m) => ({ default: m.GamePage })))

function PageLoading() {
  return <div className="flex min-h-svh items-center justify-center"><Spinner /></div>
}

/** One GamePage per game: going from /games/a to /games/b starts the new game from scratch. */
function GameRoute() {
  const { id } = useParams()
  return <Suspense fallback={<PageLoading />}><GamePage key={id} /></Suspense>
}

// Everything a keeper makes. The pages keep their own addresses.
const ATELIER_TABS = [
  { to: '/atelier', label: 'Tout' },
  { to: '/stories/mine', label: 'Histoires', also: ['/stories/create', '/stories/import'] },
  { to: '/characters/mine', label: 'Investigateurs', also: ['/characters', '/characters/joueurs'] },
  { to: '/stories/maps', label: 'Plans' },
  { to: '/characters/objets', label: 'Objets' },
]

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  // Privacy policy, terms and connector help: public, one address per language (the ChatGPT and
  // Claude directories link to them).
  ...(Object.keys(LEGAL_PATHS) as LegalKind[]).flatMap((kind) =>
    (['fr', 'en'] as const).map((lang) => ({ path: LEGAL_PATHS[kind][lang], element: <LegalPage key={`${kind}-${lang}`} kind={kind} lang={lang} /> })),
  ),
  // Free tools and scenarios: public, one address per language, prerendered at build time for search
  // engines (scripts/prerender.mjs).
  ...toolRoutes,
  // ChatGPT or Claude asks to use the MCP connector (Supabase Auth's OAuth server sends the keeper here).
  { path: '/oauth/consent', element: <RequireAuth><OAuthConsentPage /></RequireAuth> },
  // Full-screen game screen, outside the app chrome.
  { path: '/games/:id', element: <RequireAuth><GameRoute /></RequireAuth> },
  // Ambiance screen: a TV or tablet in the middle of the table, opened from the keeper's link (no account).
  { path: '/screen/:token', element: <ScreenPage /> },
  // What the ambiance screen draws for a scene, small in the game screen (no account, query params only).
  { path: '/screen-preview', HydrateFallback: PageLoading, lazy: () => import('@/screen/ScreenPreview').then((m) => ({ Component: m.ScreenPreview })) },
  // Dev only (never in a production build): the drawn décors, from query params.
  ...(import.meta.env.DEV
    ? [
        { path: '/dev/places', lazy: () => import('@/screen/PlacesGallery').then((m) => ({ Component: m.PlacesGallery })) },
        { path: '/dev/items', lazy: () => import('@/items/ItemsGallery').then((m) => ({ Component: m.ItemsGallery })) },
        { path: '/dev/items/compare', lazy: () => import('@/items/ItemsCompare').then((m) => ({ Component: m.ItemsCompare })) },
      ]
    : []),
  // Player companion: public pages opened from a table link (no account).
  {
    path: '/t/:token',
    element: <CompanionLayout />,
    children: [
      { index: true, element: <PickPage /> },
      { path: 'nouveau', element: <NewInvestigatorPage /> },
      {
        path: 'c/:characterId',
        element: <SheetPage />,
        children: [
          { index: true, element: <SheetTab /> },
          { path: 'des', element: <DiceTab /> },
          { path: 'objets', element: <ItemsTab /> },
          { path: 'carnet', element: <Notebook /> },
          { path: 'profil', element: <ProfileTab /> },
        ],
      },
    ],
  },
  {
    element: <AppLayout />,
    HydrateFallback: PageLoading,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'campaigns/:id?', lazy: () => import('@/campaigns/CampaignsPage').then((m) => ({ Component: m.CampaignsPage })) },
      { path: 'write', element: <Moved to="/stories/mine" /> },
      { path: 'write/:id', lazy: () => import('@/writing/EditorPage').then((m) => ({ Component: m.EditorPage })) },
      { path: 'first-game', element: <Moved to="/stories" /> },
      { path: 'prepare/:id', element: <Moved to="/" /> },
      { path: 'stories', element: <LibraryPage /> },
      {
        element: <Section title="Atelier" tabs={ATELIER_TABS} />,
        children: [
          { path: 'atelier', element: <AtelierPage /> },
          { path: 'stories/mine', element: <MyStoriesPage /> },
          { path: 'stories/create', element: <CreateStoryPage /> },
          { path: 'stories/import', element: <ImportPage /> },
          { path: 'stories/maps', element: <MapsPage /> },
          { path: 'characters', element: <PregensPage /> },
          { path: 'characters/mine', element: <CharactersPage /> },
          { path: 'characters/joueurs', element: <PlayersPage /> },
          { path: 'characters/objets', element: <ItemsPage /> },
          { path: 'characters/pretires', element: <Moved to="/characters" /> },
        ],
      },
      { path: 'stories/:id', element: <StoryPage /> },
      { path: 'characters/new', element: <CharacterWizardPage /> },
      { path: 'characters/:id', element: <CharacterSheetPage /> },
      { path: 'characters/:id/edit', element: <CharacterWizardPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'admin/feedback', element: <FeedbackInboxPage /> },
      { path: 'marketplace', element: <Moved to="/stories" /> },
      { path: 'import', element: <Moved to="/stories/import" /> },
    ],
  },
])

// Errors React Router catches (render, loader, action) never reach the browser's global handlers, so
// they are reported here, in one place. Responses thrown on purpose (404s...) are not errors.
const onError: ClientOnErrorFunction = (error) => {
  if (isRouteErrorResponse(error)) return
  if (!posthog.__loaded) return
  posthog.captureException(error)
  log('error', 'router error caught', { error_name: error instanceof Error ? error.name : typeof error })
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} onError={onError} />
        {/* Top toasts (players' rolls on the game screen) sit under the game's toolbar; the others stay bottom-right. */}
        <Toaster offset={{ top: 80 }} mobileOffset={{ top: 72 }} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
