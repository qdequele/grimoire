import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/t'
import { AMBIENCE_FILE } from '@/screen/ambiance'
import type { KeeperStory } from '@/preparation/story'
import library from '../../spec/sounds.json'
import type { Room } from './api'
import { CopyText, Section } from './Common'
import { effectFile, remaining, type Projection } from './stage'
import { TableAudio } from './audio'

const audioEnabled = import.meta.env.VITE_TABLE_AUDIO !== 'false'
const tracks = library.ambience.filter((x) => Object.hasOwn(AMBIENCE_FILE, x.id))
const effects = library.sfx.filter((x) => Object.hasOwn(effectFile, x.id))

export function Listener({
  view,
  screen = false,
  compact = false,
}: {
  view: Partial<Projection>
  screen?: boolean
  compact?: boolean
}) {
  const t = useT()
  const { stage, phase, elapsed = 0, offset = 0 } = view
  const [mix, set] = useState<TableAudio>()
  const [cache, loaded] = useState<'ready' | 'loading' | 'idle'>('idle')
  const [online, connect] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => connect(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const [level, volume] = useState(0.4)
  const [error, warn] = useState(false)
  const [textOnly, limit] = useState(false)
  const played = useRef<string | null>(null)
  const [now, tick] = useState(0)
  const live = phase === 'live' && online
  const available = audioEnabled && !textOnly && (!stage?.speaker || screen)
  const musicAt = stage?.musicAt
  const music = stage?.music.join(',') ?? ''
  const cue = stage?.cue
  const cueAt = stage?.cueAt
  const delta = useRef(0)
  useEffect(() => {
    delta.current = offset
  }, [offset])
  useEffect(() => () => mix?.close(), [mix])
  useEffect(() => {
    if (!live || !available || (!musicAt && !cue)) mix?.silence()
    if (!mix || !live || !available) return
    void mix.mix(music ? music.split(',') : [], musicAt ?? null, delta.current).catch(() => warn(true))
  }, [available, live, mix, music, musicAt, cue])
  useEffect(() => {
    if (!cueAt || !cue || played.current === cueAt) return
    played.current = cueAt
    if (live && available) void mix?.cue(cue, cueAt, delta.current).catch(() => warn(true))
  }, [cue, cueAt, mix, live, available])
  const until = stage?.until
  useEffect(() => {
    if (!live || !until) return
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [live, until])
  const extra =
    live && view.serverNow ? Math.max(0, Math.floor((now + offset - Date.parse(view.serverNow)) / 1000)) : 0
  const caption = [...tracks.filter((x) => stage?.music.includes(x.id)), ...effects.filter((x) => x.id === cue)]
    .map((x) => x.name[t.lang])
    .join(' · ')
  function start() {
    warn(false)
    loaded('idle')
    try {
      const current = new TableAudio()
      void current.unlock(level).catch(() => warn(true))
      set(current)
    } catch {
      warn(true)
    }
  }
  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {available && (
        <Button variant="outline" size="sm" onClick={() => (mix ? set(undefined) : start())}>
          {mix ? <Volume2 /> : <VolumeX />}
          {mix ? t('Couper le son ici') : t('Tester et activer le son')}
        </Button>
      )}
      {mix && available && (
        <input
          aria-label={t('Volume local')}
          className="min-h-8 max-w-24 accent-gold"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={level}
          onChange={(e) => {
            volume(Number(e.target.value))
            mix.setVolume(Number(e.target.value))
          }}
        />
      )}
      {mix && available && (
        <Button
          size="sm"
          variant="ghost"
          disabled={!online || cache !== 'idle'}
          onClick={async () => {
            loaded('loading')
            try {
              await mix.preload()
              loaded('ready')
            } catch {
              loaded('idle')
              warn(true)
            }
          }}
        >
          {cache === 'ready'
            ? t('Sons prêts')
            : cache === 'loading'
              ? t('Chargement des sons…')
              : t('Précharger les sons · 9 Mo')}
        </Button>
      )}
      {stage?.speaker && !screen && <span>{t('Son sur l’écran commun')}</span>}
      <label className="flex min-h-9 items-center gap-2 text-muted-foreground">
        <input
          type="checkbox"
          checked={textOnly}
          onChange={(e) => {
            limit(e.target.checked)
            set(undefined)
          }}
        />
        {t('Sous-titres seuls')}
      </label>
    </div>
  )
  return (
    <div className="space-y-2">
      {stage && (stage.scene || until != null) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="font-heading text-2xl text-gold" aria-live="polite">
            {stage.scene}
          </strong>
          {until != null && (
            <time className="font-mono text-lg tabular-nums">{remaining(until, elapsed + extra)}</time>
          )}
        </div>
      )}
      {audioEnabled &&
        (compact && !mix ? (
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer py-1">{t('Son et sous-titres')}</summary>
            {controls}
          </details>
        ) : (
          controls
        ))}
      <span className="font-serif text-lg empty:hidden" aria-live="polite">
        {live ? caption : ''}
      </span>
      {error && (
        <p className="text-sm" role="alert">
          {t('Son indisponible sur cet appareil. Les sous-titres restent visibles.')}
        </p>
      )}
    </div>
  )
}

export function Director({ room, story, scene }: { room: Room; story?: KeeperStory; scene?: string }) {
  const t = useT()
  const { session: s, act, busy } = room
  const stage = s.stage!
  const [title, type] = useState(stage.scene)
  const [minutes, set] = useState(0)
  const [reviewed, review] = useState<number>()
  const preview = stage.revision === reviewed
  const ask = (on: boolean) => review(on ? stage.revision : undefined)
  const [music, choose] = useState(stage.music)
  const [speaker, one] = useState(stage.speaker)
  const [pick, effect] = useState(effects[0].id)
  const [revoke, confirm] = useState(false)
  const live = s.phase === 'live'
  const current = story?.acts.flatMap((x) => x.scenes).find((x) => x.id === scene)
  const url = window.location.origin + '/watch/' + s.display
  const direct = (action: string, data: Record<string, unknown> = {}) =>
    act('stage', { action, stageVersion: stage.revision, ...data })
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <div className="space-y-6">
        <Section title={t('Écran commun')}>
          <p>
            {t(
              'Ce lien montre la scène publique, le tableau et les salles révélées. Toute personne qui le possède peut regarder.',
            )}
          </p>
          {s.display ? (
            <>
              <a className="block text-gold underline" href={url} target="_blank" rel="noreferrer">
                {t('Afficher en grand')} ↗
              </a>
              <div className="flex flex-wrap gap-2">
                <CopyText value={url} label={t('Copier le lien de l’écran')} />
                <Button disabled={busy} variant="outline" onClick={() => confirm(!revoke)}>
                  {t('Déconnecter l’écran')}
                </Button>
                {revoke && (
                  <Button
                    disabled={busy}
                    variant="destructive"
                    onClick={() => {
                      void direct('disconnect')
                      confirm(false)
                    }}
                  >
                    {t('Confirmer')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <Button disabled={busy} onClick={() => direct('display')}>
              {t('Créer un lien de projection')}
            </Button>
          )}
        </Section>
        <Section title={t('Scène publique')}>
          <label className="block text-sm">
            {t('Titre visible par les joueurs')}
            <Input
              value={title}
              maxLength={140}
              onChange={(e) => {
                type(e.target.value)
                ask(false)
              }}
            />
          </label>
          <label className="block text-sm">
            {t('Compte à rebours en minutes · 0 pour masquer')}
            <Input
              type="number"
              min={0}
              max={600}
              value={minutes}
              onChange={(e) => {
                set(Number(e.target.value))
                ask(false)
              }}
            />
          </label>
          {reviewed !== undefined && !preview && (
            <p role="status">{t('La table a changé. Vérifie l’aperçu puis réessaie.')}</p>
          )}
          {preview && (
            <p className="border border-gold/40 p-3 font-heading text-xl">
              {title} {minutes ? remaining(minutes * 60, 0) : ''}
            </p>
          )}
          <Button
            disabled={busy || !live || minutes < 0 || minutes > 600 || !Number.isInteger(minutes)}
            onClick={async () => {
              if (!preview) ask(true)
              else if (await direct('scene', { label: title, duration: minutes * 60, confirm: true })) ask(false)
            }}
          >
            {preview ? t('Montrer à la table') : t('Vérifier avant l’envoi')}
          </Button>
        </Section>
      </div>
      <Section title={t('Régie sonore')}>
        <Button variant="destructive" disabled={busy} onClick={() => direct('silence')}>
          {t('Silence général')}
        </Button>
        {!audioEnabled ? (
          <p className="text-sm">
            {t('Le son synchronisé est désactivé sur ce site. Les sous-titres déjà diffusés restent visibles.')}
          </p>
        ) : (
          <>
            {current?.ambience.length ? (
              <Button
                variant="outline"
                onClick={() =>
                  choose(current.ambience.filter((id) => tracks.some((x) => x.id === id)).slice(0, 3))
                }
              >
                {t('Choisir les sons de la scène en cours')}
              </Button>
            ) : null}
            <fieldset className="grid grid-cols-2 gap-1">
              <legend className="mb-2 text-sm text-muted-foreground">
                {t('Jusqu’à trois ambiances simultanées')}
              </legend>
              {tracks.map(({ id, name }) => (
                <label key={id} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={music.includes(id)}
                    disabled={!music.includes(id) && music.length >= 3}
                    onChange={(e) => choose(e.target.checked ? [...music, id] : music.filter((x) => x !== id))}
                  />
                  {name[t.lang]}
                </label>
              ))}
            </fieldset>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={speaker} onChange={(e) => one(e.target.checked)} />
              {t('Un seul haut-parleur sur l’écran commun')}
            </label>
            <Button disabled={busy || !live} onClick={() => direct('music', { music, speaker })}>
              {t('Diffuser l’ambiance')}
            </Button>
            <div className="flex flex-wrap gap-2">
              <NativeSelect aria-label={t('Bruit ponctuel')} value={pick} onChange={(e) => effect(e.target.value)}>
                {effects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name[t.lang]}
                  </option>
                ))}
              </NativeSelect>
              <Button variant="outline" disabled={busy || !live} onClick={() => direct('cue', { cue: pick })}>
                {t('Jouer une fois')}
              </Button>
            </div>
          </>
        )}
      </Section>
    </div>
  )
}
