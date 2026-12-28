import { BookOpen, Dices, FolderOpen, Users, Inbox, LogOut, MessageSquare, Settings } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, ScrollRestoration, Outlet, useLocation } from 'react-router'
import { useAuth, useProfile } from '@/auth/auth'
import { KeeperAvatar } from '@/auth/KeeperAvatar'
import { ResumeAfterLogin } from '@/auth/LoginPage'
import { rememberedNext, returnedOAuthError } from '@/auth/oauth'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { FeedbackDialog } from '@/feedback/FeedbackDialog'
import { supabase } from '@/lib/supabase'
import { useT } from '@/i18n/t'
import { LandingPage } from '@/landing/LandingPage'
import { LegalLinks } from '@/legal/LegalPage'
import { cn } from '@/lib/utils'

function AccountMenu() {
  const t = useT()
  const { session } = useAuth()
  const profile = useProfile()
  const [feedback, setFeedback] = useState(false)
  async function signOut() {
    await supabase.auth.signOut()
  }
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className="h-auto rounded-full p-0 md:w-full md:justify-start md:gap-3" aria-label={t('Compte')} />}>
        <KeeperAvatar />
        <span className="hidden text-sm md:inline">{t('Compte')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="eyebrow truncate">
            {profile.data?.display_name || session?.user.email}
            {profile.data?.is_admin && ' · admin'}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => setFeedback(true)}>
            <MessageSquare />
            {t('Donner mon avis')}
          </DropdownMenuItem>
          {profile.data?.is_admin && (
            <DropdownMenuItem render={<Link to="/admin/feedback" />}>
              <Inbox />
              {t('Avis reçus')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={signOut}>
            <LogOut />
            {t('Se déconnecter')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {/* Outside the menu, which unmounts its content when it closes. */}
    <FeedbackDialog open={feedback} onOpenChange={setFeedback} />
    </>
  )
}

/** The login page, coming back here once signed in (?next=, read by LoginPage). */
function ToLogin() {
  const { pathname, search } = useLocation()
  const next = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`
  return <Navigate to={`/login${next}`} replace />
}

/** Signed-in pages without the app chrome (the game screen, the OAuth consent page). Signed-out visitors go to /login. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, ready } = useAuth()
  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner />
      </div>
    )
  }
  if (!session) return <ToLogin />
  return children
}

/**
 * Shell for every signed-in page. Signed-out visitors get the landing page at "/" and go to /login
 * elsewhere; coming back from Google with an error, "/" goes to /login too, which shows it.
 */
export function AppLayout() {
  const { session, ready } = useAuth()
  const path = useLocation().pathname
  const isHome = path === '/' || /^\/en\/?$/.test(path)

  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner />
      </div>
    )
  }
  if (!session) return isHome && !returnedOAuthError() ? <LandingPage lang={path === '/' ? 'fr' : 'en'} /> : <ToLogin />
  // Back from Google or the sign-up confirmation e-mail, which return to the root: on to the page
  // that sent the keeper to /login (the OAuth consent page, for a chat app waiting on it).
  const resume = isHome ? rememberedNext() : null
  if (resume) return <ResumeAfterLogin to={resume} />

  return <Workspace key={session.user.id} />
}

function Workspace() {
  const t = useT()
  const { pathname, search } = useLocation()
  const [last, remember] = useState<Record<string, string>>({})
  const area = /^\/(stories|write)(?:\/|$)/.test(pathname) ? 'stories'
    : pathname.startsWith('/resources') ? 'resources'
    : pathname.startsWith('/characters') ? 'characters'
    : /^\/(settings|admin)/.test(pathname) ? 'settings' : 'games'

  // Keep the last collection or selected sheet, never a transient form or a launch URL.
  const collection = ['/stories', '/stories/mine', '/characters', '/characters/mine', '/characters/joueurs', '/resources/maps', '/resources/items'].includes(pathname)
  const sheet = /^\/characters\/[0-9a-f-]{36}$/i.test(pathname)
  const address = pathname + search
  if ((collection || sheet) && last[area] !== address) {
    remember({ ...last, [area]: address, ...(collection && { [pathname]: address }) })
  }

  const links = [
    { key: 'games', to: '/', label: t('Parties'), icon: Dices },
    { key: 'stories', to: last.stories ?? '/stories/mine', label: t('Histoires'), icon: BookOpen },
    { key: 'characters', to: last.characters ?? '/characters/mine', label: t('Investigateurs'), icon: Users },
    { key: 'resources', to: last.resources ?? '/resources/maps', label: t('Ressources'), icon: FolderOpen },
    { key: 'settings', to: '/settings', label: t('Réglages'), icon: Settings },
  ]
  return (
    <div className="min-h-svh md:grid md:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)] print:block">
      <aside className="flex items-center justify-between border-b border-gold/25 bg-card px-4 py-2 md:sticky md:top-0 md:h-svh md:overflow-y-auto md:flex-col md:items-stretch md:border-r md:border-b-0 md:py-7 print:hidden">
        <Link to="/" className="font-heading text-2xl text-gold md:mb-8 md:px-3 md:text-3xl">Grimoire</Link>
        <nav aria-label={t('Navigation principale')} className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-gold/30 bg-card pb-[env(safe-area-inset-bottom)] md:static md:flex-1 md:flex-col md:justify-start md:gap-1 md:border-0 md:bg-transparent md:pb-4">
          {links.map(({ key, to, label, icon: Icon }) => (
            <Link key={key} to={to} aria-current={area === key ? 'page' : undefined}
              className={cn('flex flex-col items-center gap-1 border-t-2 border-transparent px-1 py-2 text-[0.68rem] max-[360px]:px-0.5 max-[360px]:text-[0.625rem] font-medium text-muted-foreground hover:text-gold md:flex-row md:gap-3 md:border-t-0 md:border-l-2 md:px-3 md:py-3 md:text-sm',
                key === 'settings' && 'md:mt-auto',
                area === key && 'border-gold bg-gold/10 text-gold')}>
              <Icon className="size-5" />{label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 md:border-t md:border-gold/25 md:px-1 md:pt-4">
          <AccountMenu />
        </div>
      </aside>
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-7 md:pb-6 xl:px-10">
        <main className="flex-1 py-7 lg:py-10">
          <Outlet context={last} />
        </main>
        <footer><LegalLinks t={t} /></footer>
      </div>
      <ScrollRestoration getKey={location => location.pathname === '/' ? location.key : location.pathname + location.search} />
    </div>
  )
}
