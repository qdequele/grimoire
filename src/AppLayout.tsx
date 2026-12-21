import { Inbox, LogOut, MessageSquare, Settings } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router'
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
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { FeedbackDialog } from '@/feedback/FeedbackDialog'
import { supabase } from '@/lib/supabase'
import { useT } from '@/i18n/t'
import { LandingPage } from '@/landing/LandingPage'
import { LegalLinks } from '@/legal/LegalPage'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/stories', label: 'Histoires' },
  { to: '/characters', label: 'Investigateurs' },
  { to: '/settings', label: 'Réglages' },
]

function AccountMenu() {
  const t = useT()
  const { session } = useAuth()
  const profile = useProfile()
  const [feedback, setFeedback] = useState(false)
  const [confirmExit, askToExit] = useState(false)
  async function signOut() {
    if (session && typeof indexedDB !== 'undefined') {
      try {
        const { vault } = await import('@/field/kit')
        if (await (await vault()).hasKits(session.user.id)) {
          askToExit(true)
          return
        }
      } catch {
        // Storage or the notebook reader is unavailable. Leave a way to
        // sign out of a shared computer, even if we cannot count copies.
        askToExit(true)
        return
      }
    }
    await supabase.auth.signOut()
  }
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="rounded-full" aria-label={t('Compte')} />}>
        <KeeperAvatar />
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
          <DropdownMenuItem render={<Link to="/settings" />}>
            <Settings />
            {t('Réglages')}
          </DropdownMenuItem>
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
    <Dialog open={confirmExit} onOpenChange={askToExit}>
      <DialogContent>
        <DialogTitle>{t('Effacer les carnets hors ligne ?')}</DialogTitle>
        <DialogDescription>
          {t(
            'La déconnexion efface les carnets sur cet appareil. Avant de partir, importe tes notes ou ouvre chaque carnet et choisis « Exporter les notes ».',
          )}
        </DialogDescription>
        <Button variant="outline" onClick={() => askToExit(false)}>
          {t('Annuler')}
        </Button>
        <Button variant="destructive" onClick={() => supabase.auth.signOut()}>
          {t('Effacer et se déconnecter')}
        </Button>
      </DialogContent>
    </Dialog>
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
  const t = useT()
  const { session, ready } = useAuth()
  // The home screen has its own big title block, like the legacy menu: no top bar there.
  const isHome = useLocation().pathname === '/'

  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner />
      </div>
    )
  }
  if (!session) return isHome && !returnedOAuthError() ? <LandingPage /> : <ToLogin />
  // Back from Google or the sign-up confirmation e-mail, which return to the root: on to the page
  // that sent the keeper to /login (the OAuth consent page, for a chat app waiting on it).
  const resume = isHome ? rememberedNext() : null
  if (resume) return <ResumeAfterLogin to={resume} />

  return (
    <div className="relative flex min-h-svh flex-col">
      {isHome ? (
        <div className="absolute top-4 right-4 sm:right-10">
          <AccountMenu />
        </div>
      ) : (
        <header className="app-header">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-10">
            <Link to="/" className="font-heading text-2xl text-gold">Grimoire</Link>
            <nav className="order-last flex w-full justify-between gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-1 sm:justify-start">
              {NAV.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  className={({ isActive }) =>
                    cn(
                      'px-0.5 py-1.5 text-[0.625rem] font-semibold tracking-wider whitespace-nowrap text-muted-foreground uppercase hover:text-gold sm:px-3 sm:text-xs sm:tracking-[0.14em]',
                      isActive && 'text-gold',
                    )
                  }
                >
                  {t(n.label)}
                </NavLink>
              ))}
            </nav>
            <AccountMenu />
          </div>
        </header>
      )}
      <main className={cn('mx-auto w-full max-w-6xl flex-1 px-4 sm:px-10', isHome ? 'py-16 lg:py-[4.5rem]' : 'py-10')}>
        <Outlet />
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-10">
        <LegalLinks t={t} />
      </footer>
    </div>
  )
}
