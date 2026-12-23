import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import posthog from 'posthog-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase, type Tables } from '@/lib/supabase'
import { useLang } from '@/settings/lang'
import { accountGone, followSession, type SessionSource } from './account'
import { forgetOAuthError } from './oauth'

interface AuthState {
  session: Session | null
  /** false until the stored session has been read, to avoid flashing the login page. */
  ready: boolean
}

const AuthContext = createContext<AuthState>({ session: null, ready: false })

/**
 * Tell PostHog who the keeper is: identified by the Supabase user id (stable), with e-mail and name
 * as person properties only. Called with every session the app learns of, but identifies only when
 * the account changes (not on token refreshes) and resets when the account is really gone.
 */
function followPostHogIdentity(source: SessionSource, session: Session | null, error?: unknown): void {
  if (!posthog.__loaded) return
  const identified = posthog.get_property('$user_state') === 'identified'
  if (session) {
    const userId = session.user.id
    if (identified && posthog.get_distinct_id() === userId) return
    // Switching directly between accounts: start clean before identifying the new one.
    if (identified) posthog.reset()
    const meta = session.user.user_metadata ?? {}
    const name = meta.full_name ?? meta.name
    posthog.identify(userId, {
      ...(session.user.email ? { email: session.user.email } : {}),
      ...(typeof name === 'string' && name ? { name } : {}),
    })
  } else if (identified && accountGone(source, error)) {
    posthog.reset()
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, ready: false })
  const queryClient = useQueryClient()

  useEffect(() => {
    const follow = (source: SessionSource, session: Session | null, error?: unknown) => {
      // Nothing of one account stays for the next (cached data, drafts): see followAccount.
      // A session that could not be checked (offline at start-up) is not a sign-out: see accountGone.
      followSession(source, session?.user.id ?? null, queryClient, error)
      followPostHogIdentity(source, session, error)
      // Signed in: an error Google sent back earlier in this visit is no longer news.
      if (session) forgetOAuthError()
      setState({ session, ready: true })
    }
    supabase.auth.getSession().then(({ data, error }) => follow('getSession', data.session, error))
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      follow(event, session)
      // Accounts made with Google skip the sign-up form, which records the keeper's
      // language for the e-mails (supabase/templates read user_metadata.lang): record it now.
      // Deferred: Auth calls made inside this callback deadlock.
      if (session && !session.user.user_metadata?.lang)
        setTimeout(() => void supabase.auth.updateUser({ data: { lang: useLang.getState().lang } }))
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

export function useProfile() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Tables<'profiles'>> => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId!).single()
      if (error) throw error
      return data
    },
  })
}
