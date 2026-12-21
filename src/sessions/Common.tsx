import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Pause, TriangleAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import type { Room } from './api'
import { remainingTime } from './model'

export function Section({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('min-w-0 space-y-4 border-t border-gold/40 pt-4 wrap-anywhere', className)}>
      <h3 className="font-heading text-2xl leading-tight">{title}</h3>
      {children}
    </section>
  )
}

export function CopyText({ value, label }: { value: string; label?: string }) {
  const t = useT()
  const [state, set] = useState<'copied' | 'failed'>()
  return (
    <>
      <Button
        variant="outline"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('copied')
          } catch {
            set('failed')
          }
        }}
      >
        {state === 'copied' ? <Check /> : <Copy />}
        {state === 'copied' ? t('Copié') : (label ?? t('Copier'))}
      </Button>
      {state === 'failed' && (
        <code className="block max-w-full select-all whitespace-pre-wrap wrap-anywhere">{value}</code>
      )}
    </>
  )
}

export function Tabs<T extends string>({
  choices,
  value,
  set,
  compact = false,
}: {
  choices: [T, string][]
  value: T
  set: (key: T) => void
  compact?: boolean
}) {
  return (
    <div
      role="group"
      className={cn(
        'flex flex-wrap gap-1 border-y border-gold/35 py-1.5 print:hidden',
        compact && 'grid grid-cols-3 gap-0 border-t-0 py-0 sm:grid-cols-6',
        compact && choices.length === 5 && 'sm:grid-cols-5',
      )}
    >
      {choices.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => set(key)}
          className={cn(
            'min-h-10 cursor-pointer px-3 text-sm font-medium hover:text-gold aria-pressed:bg-gold/10 aria-pressed:text-gold',
            compact && 'min-h-11 px-1',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export function Notice({ error, stale, refresh }: { error?: string; stale: boolean; refresh: () => void }) {
  const t = useT()
  if (!error && !stale) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 border border-gold/40 p-3 text-sm">
      <TriangleAlert className="size-4 text-gold" />
      {stale
        ? t('Connexion interrompue. Les informations peuvent être anciennes.')
        : error === 'note_changed'
          ? t('Cette note a changé ailleurs. Relis les deux versions avant de choisir.')
          : error === 'stage_changed'
            ? t('La table a changé. Vérifie l’aperçu puis réessaie.')
            : error === 'seat_unavailable'
              ? t('Cette place est déjà prise. Choisis une autre fiche ou demande au gardien de libérer la place.')
              : error === 'points_changed'
                ? t('Les points ont changé. Vérifie les valeurs avant de recommencer.')
                : t('Action non confirmée. Actualise la table et vérifie avant de réessayer.')}
      <Button size="sm" variant="outline" onClick={refresh}>
        {t('Actualiser')}
      </Button>
    </div>
  )
}

function Beat({ s, seconds, act, busy }: { s: Room['session']; seconds: number } & Pick<Room, 'act' | 'busy'>) {
  const t = useT()
  const [label, edit] = useState('')
  const [minutes, set] = useState(15)
  const beat = s.checkpoint?.beat
  if (beat) {
    const left = Math.ceil((beat.at - seconds) / 60)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-gold" role="status">
        <span>
          {left > 0 ? t('Repère privé dans {n} min', { n: left }) : t('Repère de scène atteint')} · {beat.label}
        </span>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('beat', { minutes: 0 })}>
          {t('Retirer le repère')}
        </Button>
      </div>
    )
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-gold">{t('Repère de scène privé')}</summary>
      <form
        className="mt-2 flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          if (label.trim() && (await act('beat', { minutes, label }))) edit('')
        }}
      >
        <label>
          {t('Rappel pour le gardien')}
          <Input required maxLength={120} value={label} onChange={(e) => edit(e.target.value)} />
        </label>
        <label>
          {t('Dans combien de minutes ?')}
          <Input
            type="number"
            min={1}
            max={600}
            required
            value={minutes || ''}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <Button type="submit" disabled={busy || !label.trim()}>
          {t('Placer le repère')}
        </Button>
      </form>
    </details>
  )
}

export function ClockBar({ session: s, keeper, act, busy }: Room) {
  const t = useT()
  const [live, set] = useState(s.elapsed)
  useEffect(() => {
    const start = Date.now()
    if (s.phase !== 'live') return
    const timer = setInterval(() => set(s.elapsed + Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [s.elapsed, s.phase])
  const seconds = s.phase === 'live' ? Math.max(live, s.elapsed) : s.elapsed
  const phase = {
    lobby: t('Accueil des joueurs'),
    live: t('En séance'),
    paused: t('Pause pour la table'),
    ended: t('Séance terminée'),
    finished: t('Enquête terminée'),
  }
  const timing = remainingTime(s.budget ?? 0, seconds)
  return (
    <div className={cn('flex flex-wrap items-center gap-3', !keeper && 'justify-between gap-1 text-sm')}>
      <strong className="text-gold" role="status">
        {phase[s.phase]}
      </strong>
      <span className="font-mono text-sm tabular-nums">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
      {s.phase === 'live' && (
        <Button
          variant="outline"
          className={keeper ? undefined : 'min-h-11 px-2 text-xs tracking-normal'}
          disabled={busy}
          onClick={() => act('pause')}
        >
          <Pause />
          {keeper ? t('Pause') : t('Demander une pause')}
        </Button>
      )}
      {keeper && (s.phase === 'lobby' || s.phase === 'paused') && (
        <Button disabled={busy} onClick={() => act(s.phase === 'lobby' ? 'start' : 'resume')}>
          {s.phase === 'lobby' ? t('Commencer la séance') : t('Reprendre la séance')}
        </Button>
      )}
      {keeper && (s.phase === 'live' || s.phase === 'paused') && (
        <Beat s={s} act={act} seconds={seconds} busy={busy} />
      )}
      {keeper && s.phase === 'live' && s.budget > 0 && (
        <p className="text-sm text-muted-foreground">
          {timing.soon
            ? t('Rapproche un indice ou choisis une fin de scène pour faire une pause.')
            : t('Encore environ {n} min', { n: timing.minutes })}
        </p>
      )}
    </div>
  )
}
