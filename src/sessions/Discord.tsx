import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT, type T } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import { Choice, Toggle } from '@/writing/Fields'
import { Section } from './Common'

export const discordEnabled = import.meta.env.VITE_DISCORD_BRIDGE_ENABLED === 'true'
type Kind = 'invite' | 'dice' | 'recap' | 'reminder'
type Stage = 'waiting' | 'sending' | 'delivered' | 'cancelled' | 'failed' | 'unknown'
type Status = {
  active: boolean
  connected: boolean
  verified?: boolean
  binding?: string
  channel?: string
  permissions?: Kind[]
  options?: Array<{ kind: Kind | 'test'; proof: string; preview: string; due: string; created: string }>
  jobs?: Array<{ id: string; kind: Kind | 'test'; state: Stage; due: string; tries: number }>
}

function names(t: T) {
  return {
    test: t('Essai du salon'),
    invite: t('Invitation au salon d’accueil'),
    dice: t('Jets publics'),
    recap: t('Résumés approuvés'),
    reminder: t('Rappels de séance'),
  }
}

async function request(game: string, lang: string, action: string, fields: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke<Status>('discord-bridge', {
    body: { game, lang, action, ...fields },
  })
  if (!data || error) throw Error('delivery_unavailable')
  return data
}

export function Discord({ game }: { game: string }) {
  const t = useT()
  const { session } = useAuth()
  const cache = useQueryClient()
  const queryKey = ['discord', game, t.lang, session?.user.id]
  const read = useQuery({
    queryKey,
    queryFn: () => request(game, t.lang, 'status'),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const [busy, wait] = useState(false)
  const [failure, fail] = useState(false)
  const [authorized, consent] = useState(false)
  const [chosen, pick] = useState('')
  const [confirm, ask] = useState('')
  const status = read.data
  const send = async (action: string, data: Record<string, unknown> = {}) => {
    if (busy) return
    wait(true)
    fail(false)
    try {
      const changed = await request(game, t.lang, action, { ...data, binding: status?.binding })
      await cache.cancelQueries({ queryKey })
      cache.setQueryData(queryKey, changed)
      ask('')
      pick('')
      consent(false)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  const opts = status?.options ?? []
  const item = opts.find((o) => o.proof === chosen) ?? opts[0]
  const permissions = status?.permissions ?? []
  const labels = names(t)
  const states: Record<Stage, string> = {
    waiting: t('En attente'),
    sending: t('Envoi…'),
    delivered: t('Livré'),
    cancelled: t('Annulé'),
    failed: t('Échec'),
    unknown: t('Envoi incertain. Vérifie le salon.'),
  }
  return (
    <Section title="Discord">
      <p>
        {t(
          'La partie fonctionne sans Discord. Chaque message demande ta confirmation. Tout le salon pourra en conserver une copie.',
        )}
      </p>
      {(failure || read.error || (status && !status.active)) && (
        <p role="alert">{t('Envoi indisponible. Vérifie le salon puis actualise avant de réessayer.')}</p>
      )}
      <Button
        variant="outline"
        disabled={busy || read.isFetching}
        onClick={() => {
          fail(false)
          ask('')
          void read.refetch()
        }}
      >
        {t('Actualiser')}
      </Button>
      {status?.connected ? (
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p>
              {t('Salon autorisé')} · {status.channel}
            </p>
            <Button variant="outline" onClick={() => send('disconnect')}>
              {t('Déconnecter et supprimer les envois en attente')}
            </Button>
          </div>
          {status.active && status.verified && (
            <>
              <div className="grid gap-1 sm:grid-cols-2">
                {(['invite', 'dice', 'recap', 'reminder'] as const).map((kind) => (
                  <Toggle
                    key={kind}
                    label={labels[kind]}
                    checked={permissions.includes(kind)}
                    set={(enabled) =>
                      void send('permissions', {
                        permissions: enabled ? [...permissions, kind] : permissions.filter((k) => k !== kind),
                      })
                    }
                  />
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Pour un rappel, autorise aussi la date dans ta campagne. Les résumés longs ou avec des liens restent disponibles par copie.',
                )}
              </p>
            </>
          )}
          {item && (
            <div className="space-y-3 border border-gold/40 p-4">
              <Choice
                label={t('Message à vérifier')}
                value={item.proof}
                set={(v) => {
                  pick(v)
                  ask('')
                }}
                options={opts.map((o) => [
                  o.proof,
                  labels[o.kind] +
                    ' · ' +
                    t.date(o.created, {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    }),
                ])}
              />
              <p className="whitespace-pre-wrap">{item.preview}</p>
              {item.kind === 'reminder' && (
                <p>{t('Envoi prévu une heure avant la séance, ou dès que possible.')}</p>
              )}
              <Toggle
                label={t('Je confirme ce texte et ce salon.')}
                checked={confirm === item.proof}
                set={(v) => ask(v ? item.proof : '')}
              />
              <Button
                disabled={confirm !== item.proof}
                onClick={() => send('enqueue', { proof: item.proof, preview: item.preview, confirm: true })}
              >
                {item.kind === 'reminder' ? t('Programmer ce rappel') : t('Envoyer dans le salon')}
              </Button>
            </div>
          )}
          {status.jobs?.some((j) => j.state === 'waiting') && (
            <Button variant="outline" onClick={() => send('retry')}>
              {t('Traiter le prochain envoi dû')}
            </Button>
          )}
          {status.jobs?.map((j) => (
            <div key={j.id} className="flex flex-wrap items-center gap-2 text-sm">
              <p>
                {labels[j.kind]} · {states[j.state]} ·{' '}
                {t.date(j.due, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </p>
              {j.state === 'waiting' && (
                <Button size="sm" variant="ghost" onClick={() => send('cancel', { id: j.id })}>
                  {t('Annuler')}
                </Button>
              )}
            </div>
          ))}
        </fieldset>
      ) : (
        status?.active && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const webhook = new FormData(form).get('webhook')
              form.reset()
              void send('bind', { webhook, authorized })
            }}
          >
            <label className="block">
              {t('URL privée du webhook Discord')}
              <Input autoComplete="off" type="password" required name="webhook" maxLength={400} />
            </label>
            <Toggle label={t('Je suis autorisé à connecter ce salon.')} checked={authorized} set={consent} />
            <Button type="submit" disabled={!authorized || busy}>
              {t('Vérifier le salon sans envoyer')}
            </Button>
          </form>
        )
      )}
    </Section>
  )
}
