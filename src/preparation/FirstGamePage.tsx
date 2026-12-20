import { ArrowRight, ChevronLeft, ChevronRight, Clock3, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { useT, type T } from '@/i18n/t'
import { isPlace, isPreset, isTime } from '@/screen/ambiance'
import { Stage } from '@/screen/Stage'
import { useMarketplaceStories, useStory } from '@/stories/api'
import { langCode, languageName } from '@/stories/languages'
import { StoryText } from '@/tools/scenarios/StoryText'
import { useCreatePreparation, useOpenPreparations } from './api'
import { defaults, newDraft, type Settings } from './model'
import { asChoice, duration, fit, recommend, type Choice } from './recommend'
import { SetupQuestions } from './SetupQuestions'
import type { KeeperStory } from './story'

function playerRange(t: T, { players }: KeeperStory['meta']) {
  if (!players?.min || !players.max) return t('Groupe à vérifier')
  return players.min === players.max
    ? t.n(players.min, '{n} joueur', '{n} joueurs')
    : t('{min} à {max} joueurs', { min: players.min, max: players.max })
}

function durationLabel(t: T, raw: string) {
  const length = duration(raw)
  if (!length) return raw
  const { sessions, min, max } = length
  const hours = min === max ? t('{n} h', { n: min }) : t('{min}–{max} h', { min, max })
  return sessions === 1 ? hours : t('{n} séances de {hours}', { n: sessions, hours })
}

export function FitAdvice({ story, settings }: { story: KeeperStory; settings: Settings }) {
  const t = useT()
  const result = fit(story, settings)
  const advice = [
    result.group === 'adapt' && t('Prévu pour {range}. Adapte les rôles à ton groupe.', { range: playerRange(t, story.meta) }),
    result.group === 'unknown' && t('Vérifie le nombre de rôles avant de jouer.'),
    result.time === 'unknown' && t('Vérifie la durée avant de jouer.'),
    result.time === 'tight' && t('La séance risque de déborder. Prévois une scène à raccourcir.'),
    (result.time === 'long' || result.time === 'many') && t('Prévois une autre soirée pour finir cette histoire.'),
  ].filter(Boolean)
  if (advice.length) return <p className="border-l-2 border-gold pl-3 text-sm text-gold">{advice.join(' ')}</p>
  return (
    <p className="text-sm text-gold">
      {[
        t('Groupe et durée adaptés'),
        result.short && settings.hours > 0 && settings.experience === 'first' && t('format court pour débuter'),
        result.atmosphere && t('ambiance choisie'),
      ].filter(Boolean).join(' · ')}
    </p>
  )
}

function Artwork({ story }: { story: KeeperStory }) {
  const screen = story.acts[0].scenes[0].screen
  const scene = useMemo(() => ({
    image: null, sounds: [], place: isPlace(screen?.place) ? screen.place : 'harbour' as const,
    time: isTime(screen?.time) ? screen.time : 'night' as const,
    preset: isPreset(screen?.preset) ? screen.preset : 'fog' as const,
  }), [screen])
  return (
    <div aria-hidden="true" className="relative aspect-[2.8] overflow-hidden border-b border-gold/40 bg-black">
      <div className="scr-root" style={{ position: 'absolute' }}><Stage scene={scene} handout={null} /></div>
    </div>
  )
}

function ChooseStory({ choices, fixed }: { choices: Choice[]; fixed: boolean }) {
  const t = useT()
  const navigate = useNavigate()
  const create = useCreatePreparation()
  const open = useOpenPreparations()
  const [settings, setSettings] = useState<Settings>(() => ({
    ...defaults, players: fixed ? Math.max(1, Math.min(12, choices[0]?.story.meta.players?.min ?? defaults.players)) : defaults.players,
  }))
  const [index, setIndex] = useState(0)
  useEffect(() => { window.scrollTo(0, 0) }, [])
  const ranked = recommend(choices, settings, t.lang)
  const current = ranked[index] ?? ranked[0]
  if (!current) return <Unavailable />
  const { id, story, updatedAt } = current
  const { meta } = story
  const existing = open.data?.find((row) => row.story_id === id)
  const language = langCode(meta.lang)
  const move = (delta: number) => setIndex((ranked.indexOf(current) + delta + ranked.length) % ranked.length)
  function start() {
    if (existing) { void navigate(`/prepare/${existing.id}`); return }
    create.mutate({ storyId: id, draft: newDraft(story, settings, updatedAt) }, {
      onSuccess: (prep) => { void navigate(`/prepare/${prep}`) },
    })
  }
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[5fr_6fr] lg:gap-16">
      <section className="flex min-w-0 flex-col gap-7">
        <header className="space-y-3">
          <p className="eyebrow">{t('Guide du gardien')}</p>
          <h1 className="font-heading text-4xl leading-tight text-balance sm:text-5xl">{t('Préparer la partie')}</h1>
          <p className="font-serif text-xl leading-snug text-muted-foreground">
            {fixed ? t('Décris ta table pour préparer cette histoire.') : t('Cinq questions pour trouver une enquête à mener avec tes amis.')}
          </p>
          <span className="double-rule" aria-hidden="true" />
        </header>
        <SetupQuestions settings={settings} change={(patch) => {
          setSettings({ ...settings, ...patch })
          setIndex(0)
          create.reset()
        }} />
        <a href="#suggestion" className="flex min-h-11 items-center justify-center gap-2 border border-gold/50 text-sm text-gold lg:hidden">
          {fixed ? t('Ton choix') : t('Voir la suggestion')} <ArrowRight className="size-4" />
        </a>
        <Link to="/stories" className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-gold">
          {t('Choisir moi-même dans la bibliothèque')}
        </Link>
      </section>
      <section id="suggestion" tabIndex={-1} className="min-w-0 scroll-mt-4 border border-gold/50 bg-card shadow-xl">
        <Artwork story={story} />
        <div className="flex flex-col gap-4 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">{fixed ? t('Ton choix') : index === 0 ? t('Notre suggestion') : t('Autre possibilité')}</p>
            {ranked.length > 1 && (
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" onClick={() => move(-1)} aria-label={t('Histoire précédente')}><ChevronLeft /></Button>
                <span className="text-xs tabular-nums text-muted-foreground">{ranked.indexOf(current) + 1} / {ranked.length}</span>
                <Button variant="ghost" size="icon" onClick={() => move(1)} aria-label={t('Histoire suivante')}><ChevronRight /></Button>
              </div>
            )}
          </div>
          <div aria-live="polite" aria-atomic="true" className="space-y-2">
            <h2 className="font-heading text-3xl leading-tight text-balance wrap-anywhere">{meta.title}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><Users className="size-4" /> {playerRange(t, meta)}</span>
              {meta.duration && <span className="flex items-center gap-1.5"><Clock3 className="size-4" /> {durationLabel(t, meta.duration)}</span>}
              {language && <span className={language !== t.lang ? 'text-gold' : ''}>{languageName(language, t.lang)}</span>}
            </div>
            <FitAdvice story={story} settings={settings} />
          </div>
          {meta.summary && <p className="font-serif text-xl leading-snug wrap-anywhere"><StoryText text={meta.summary} /></p>}
          <p className="text-sm leading-relaxed text-muted-foreground">
            <strong>{t('Thèmes sensibles')}</strong> · {meta.contentWarnings.join(', ') || t('À vérifier avec le groupe.')}
          </p>
          {existing && <p className="text-sm">{t('Tu as déjà un dossier pour cette histoire. Il conserve tes choix et tes notes.')}</p>}
          <Button size="lg" className="h-auto min-h-12 whitespace-normal" disabled={create.isPending || open.isPending} onClick={start}>
            {existing ? t('Reprendre la préparation') : t('Préparer cette histoire')}
            {create.isPending ? <Spinner /> : <ArrowRight data-icon="inline-end" />}
          </Button>
          {create.error && <p role="alert">{t('Impossible de créer le dossier. Vérifie ta connexion et réessaie.')}</p>}
        </div>
      </section>
    </div>
  )
}

function Unavailable() {
  const t = useT()
  return (
    <div className="space-y-4">
      <p role="alert">{t('Aucune histoire jouable ici. Vérifie que le scénario contient une première scène.')}</p>
      <Link to="/stories" className="text-gold underline">{t('Bibliothèque')}</Link>
    </div>
  )
}

function Library() {
  const rows = useMarketplaceStories()
  const choices = useMemo(() => rows.data?.map(asChoice).filter((c) => c !== null) ?? [], [rows.data])
  if (rows.isPending) return <Skeleton className="h-64" />
  if (rows.error) return <LoadingError retry={() => void rows.refetch()} />
  return <ChooseStory choices={choices} fixed={false} />
}

function Selected({ id }: { id: string }) {
  const row = useStory(id)
  const choice = useMemo(() => row.data && asChoice(row.data), [row.data])
  if (row.isPending) return <Skeleton className="h-64" />
  if (row.error) return <LoadingError retry={() => void row.refetch()} />
  return choice ? <ChooseStory choices={[choice]} fixed /> : <Unavailable />
}

export function LoadingError({ retry }: { retry: () => void }) {
  const t = useT()
  return (
    <div className="space-y-3">
      <p role="alert">{t('Impossible de charger le dossier.')}</p>
      <Button variant="outline" onClick={retry}>{t('Réessayer')}</Button>
    </div>
  )
}

export function FirstGamePage() {
  const [params] = useSearchParams()
  const id = params.get('story')
  return id ? <Selected id={id} key={id} /> : <Library />
}
