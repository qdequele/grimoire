import { useState } from 'react'
import { useParams } from 'react-router'
import { LEGAL_PATHS } from '@/legal/paths'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/database.types'
import { CopyText, Section } from '@/sessions/Common'
import { discordEnabled } from '@/sessions/Discord'
import { deviceFor } from '@/sessions/api'
import { useLedger, useSchedule, type Write } from './api'
import { downloadCalendar, instant, localInput, when, type Meeting } from './calendar'

function Chosen({ m }: { m: Meeting }) {
  const t = useT()
  return (
    <div className="space-y-2">
      {m.cancelled && <p className="text-gold">{t('Séance annulée')}</p>}
      {m.chosen && (
        <>
          <p className="font-heading text-2xl">{when(m.chosen, t.lang)}</p>
          <p>{t('Durée de {minutes} minutes', { minutes: m.minutes })}</p>
          <Button variant="outline" onClick={() => downloadCalendar(m)}>
            {t('Télécharger le calendrier (.ics)')}
          </Button>
        </>
      )}
    </div>
  )
}

function Ballot({ m, run, busy }: { m: Meeting; run: Write<Meeting | null>; busy: boolean }) {
  const t = useT()
  const [name, type] = useState(m.mine?.name ?? '')
  const [votes, set] = useState(m.mine?.choices ?? [])
  return (
    <Section title={m.label}>
      <Chosen m={m} />
      {!m.chosen && !m.cancelled && (
        <>
          <p>
            {t('Heures locales sur ton appareil. Seul le gardien voit les noms.')}{' '}
            <a className="text-gold underline" href={LEGAL_PATHS.privacy[t.lang]} target="_blank" rel="noreferrer">
              {t('Confidentialité')} ↗
            </a>
          </p>
          <label className="block text-sm">
            {t('Ton prénom ou pseudonyme')}
            <Input autoComplete="off" maxLength={60} value={name} onChange={(e) => type(e.target.value)} />
          </label>
          {m.options.map((date, i) => (
            <label className="flex min-h-12 items-center gap-3" key={date}>
              <input
                type="checkbox"
                className="size-5 accent-gold"
                checked={votes.includes(date)}
                onChange={(e) => set(e.target.checked ? [...votes, date] : votes.filter((d) => d !== date))}
              />
              <span className="flex-1">
                {when(date, t.lang)}
                <small className="block text-muted-foreground">
                  {m.zone} · {when(date, t.lang, m.zone)}
                </small>
              </span>
              <span>{m.counts[i]} ✓</span>
            </label>
          ))}
          <Button
            disabled={busy || !name.trim()}
            onClick={() => run('vote', { version: m.version, name, choices: votes })}
          >
            {votes.length ? t('Enregistrer mes disponibilités') : t('Aucune date ne convient')}
          </Button>
        </>
      )}
      {m.mine && (
        <div className="space-y-2">
          <p role="status">{t('Réponse enregistrée pour {name}', { name: m.mine.name })}</p>
          <Button variant="outline" disabled={busy} onClick={() => run('withdraw')}>
            {t('Retirer ma réponse')}
          </Button>
        </div>
      )}
    </Section>
  )
}
export function MeetingPage() {
  const { token = '' } = useParams()
  return <Guest key={token} token={token} />
}
function Guest({ token }: { token: string }) {
  const t = useT()
  const [device] = useState(() => deviceFor('meeting-' + token))
  const { value, busy, run, error, pending, refresh } = useLedger<Meeting | null>(
    ['poll', token],
    async (action = 'view', data = {}) => {
      const { data: result } = await supabase
        .rpc('calendar_poll', { p_token: token, p_device: device, p_action: action, p_data: data as Json })
        .throwOnError()
      return result as unknown as Meeting | null
    },
  )
  return (
    <main className="mx-auto max-w-xl space-y-6 p-6 wrap-anywhere">
      <h1 className="eyebrow">Grimoire · {t('Prochaine séance')}</h1>
      {error && <p role="alert">{t('La proposition a changé ou n’est plus disponible.')}</p>}
      {value ? (
        <Ballot key={value.version + '-' + String(!!value.mine)} m={value} run={run} busy={busy} />
      ) : (
        !pending && !error && <p>{t('La proposition a changé ou n’est plus disponible.')}</p>
      )}
      <Button variant="outline" onClick={refresh}>
        {t('Actualiser')}
      </Button>
    </main>
  )
}

function Propose({
  saved,
  run,
  busy,
  close,
}: {
  saved?: Meeting
  run: Write<Meeting[]>
  busy: boolean
  close: () => void
}) {
  const t = useT()
  const [label, name] = useState(saved?.label ?? '')
  const [minutes, duration] = useState(saved?.minutes ?? 180)
  const [options, set] = useState(saved?.options.map((d) => localInput(new Date(d))) ?? [''])
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const dates = options.map(instant)
  const valid =
    label.trim() &&
    dates.every(Boolean) &&
    new Set(dates).size === dates.length &&
    minutes >= 15 &&
    minutes <= 1440 &&
    Number.isInteger(minutes)
  return (
    <form
      className="space-y-4 border border-gold/40 bg-card p-5"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          valid &&
          (await run(saved ? 'change' : 'new', {
            id: saved?.id,
            version: saved?.version,
            label,
            minutes,
            zone,
            options: dates,
          }))
        )
          close()
      }}
    >
      <label className="block text-sm">
        {t('Titre de l’invitation')}
        <Input value={label} maxLength={120} required onChange={(e) => name(e.target.value)} />
      </label>
      <label className="block text-sm">
        {t('Durée en minutes')}
        <Input
          type="number"
          value={minutes}
          min={15}
          max={1440}
          required
          onChange={(e) => duration(Number(e.target.value))}
        />
      </label>
      <p>{zone}</p>
      {options.map((date, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-center gap-2">
            <Input
              type="datetime-local"
              required
              aria-label={t('Date proposée {n}', { n: i + 1 })}
              value={date}
              onChange={(e) => set(options.map((v, j) => (i === j ? e.target.value : v)))}
            />
            {options.length > 1 && (
              <Button variant="ghost" onClick={() => set(options.filter((_, j) => i !== j))}>
                {t('Retirer')}
              </Button>
            )}
          </div>
          {date && (
            <p className="text-sm text-gold">{dates[i] ? when(dates[i], t.lang) : t('Heure locale invalide.')}</p>
          )}
        </div>
      ))}
      {saved && (
        <p className="text-sm">{t('Changer les dates efface les réponses et le rendez-vous précédents.')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!valid || busy}>
          {t('Proposer ces dates')}
        </Button>
        <Button variant="outline" disabled={options.length >= 12} onClick={() => set([...options, ''])}>
          {t('Ajouter une date')}
        </Button>
        <Button variant="ghost" onClick={close}>
          {t('Annuler')}
        </Button>
      </div>
    </form>
  )
}

export function Meetings({ id }: { id: string }) {
  const t = useT()
  const { value, run, busy, error, refresh } = useSchedule(id)
  const [editor, set] = useState<string>()
  const [confirmation, ask] = useState('')
  return (
    <Section title={t('Prochaine séance')}>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => set('new')}>{t('Planifier une séance')}</Button>
        <Button variant="outline" onClick={refresh}>
          {t('Actualiser')}
        </Button>
      </div>
      {error && <p role="alert">{t('La proposition a changé ou n’est plus disponible.')}</p>}
      {editor && (
        <Propose
          key={editor}
          saved={value?.find((m) => m.id === editor)}
          run={run}
          busy={busy}
          close={() => set(undefined)}
        />
      )}
      {value?.map((m) => {
        const url = window.location.origin + '/meet/' + m.token
        const submit = (action: string, data: Record<string, unknown> = {}) =>
          run(action, { id: m.id, version: m.version, ...data })
        return (
          <article key={m.id} className="space-y-4 border-t border-gold/30 pt-5">
            <h3 className="font-heading text-2xl">{m.label}</h3>
            <Chosen m={m} />
            {!m.cancelled && (
              <>
                {discordEnabled && m.chosen && (
                  <div className="space-y-2">
                    <Button
                      disabled={busy}
                      variant="outline"
                      aria-pressed={m.reminders}
                      onClick={() => submit('reminders', { enabled: !m.reminders })}
                    >
                      {m.reminders ? t('Interdire les rappels Discord') : t('Autoriser un rappel Discord')}
                    </Button>
                    {m.reminders && (
                      <p className="text-sm">
                        {t(
                          'Confirme ensuite le message et le salon dans la séance ou le résumé d’une partie de la campagne.',
                        )}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <CopyText value={m.label + '\n' + url} label={t('Copier l’invitation')} />
                  <a
                    className="self-center text-sm text-gold underline"
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('Voir comme invité')} ↗
                  </a>
                </div>
                {m.options.map((date, i) => (
                  <div key={date} className="flex flex-wrap items-center justify-between gap-2">
                    <p>
                      {when(date, t.lang)} · {m.counts[i]} ✓
                      <small className="block text-muted-foreground">
                        {m.votes
                          ?.filter((v) => v.choices.includes(date))
                          .map((v) => v.name)
                          .join(', ')}
                      </small>
                    </p>
                    {date !== m.chosen && (
                      <Button variant="outline" disabled={busy} onClick={() => submit('choose', { chosen: date })}>
                        {t('Retenir cette date')}
                      </Button>
                    )}
                  </div>
                ))}
                {m.votes
                  ?.filter((v) => !v.choices.length)
                  .map((v, i) => (
                    <p key={i}>
                      {v.name} · {t('Aucune disponibilité')}
                    </p>
                  ))}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => set(m.id)}>
                {t('Modifier les dates')}
              </Button>
              {(['rotate', 'cancel'] as const).map((x) =>
                x === 'cancel' && m.cancelled ? null : confirmation === x + m.id ? (
                  <Button
                    key={x}
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      ask('')
                      void submit(x)
                    }}
                  >
                    {t('Confirmer')}
                  </Button>
                ) : (
                  <Button key={x} variant="ghost" onClick={() => ask(x + m.id)}>
                    {x === 'cancel' ? t('Annuler le rendez-vous') : t('Remplacer le lien')}
                  </Button>
                ),
              )}
            </div>
          </article>
        )
      })}
    </Section>
  )
}
