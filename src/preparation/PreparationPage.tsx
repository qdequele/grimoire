import { ArrowRight, BookOpen, Check, Drama, LockKeyhole, Play, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useCharacters, type CharacterRow } from '@/characters/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import { useStory } from '@/stories/api'
import { usePreparation, usePreparedLaunch, type Preparation } from './api'
import { Briefing } from './Briefing'
import { FitAdvice, LoadingError } from './FirstGamePage'
import { Party } from './Party'
import { partyNames } from './model'
import { Rehearsal } from './Rehearsal'
import { SetupPanel } from './SetupPanel'
import { asChoice, type Choice } from './recommend'
import { useDraftEditor } from './useDraftEditor'

type Section = 'briefing' | 'party' | 'practice'

function Editor({ prep, choice, characters, reload }: {
  prep: Preparation; choice: Choice; characters: CharacterRow[]; reload: () => void
}) {
  const t = useT()
  const navigate = useNavigate()
  const { draft, edit, saved, dirty, problem, retry, blocker } = useDraftEditor(prep)
  const { story } = choice
  const [section, setSection] = useState<Section>('briefing')
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { window.scrollTo(0, 0) }, [])
  const launch = usePreparedLaunch()
  const updated = choice.updatedAt !== draft.storyUpdatedAt
  const names = partyNames(draft.party, characters)
  const missing = names.some((name) => !name) || new Set(draft.party).size !== draft.party.length
  const sections = [
    ['briefing', t('Le dossier'), BookOpen],
    ['party', t('Équipe · {n}', { n: draft.party.length }), Users],
    ['practice', t('Répétition'), Drama],
  ] as const
  const canLaunch = !missing && !dirty && !updated && !launch.isPending
  const launchConflict = ['preparation_changed', 'story_changed', 'invalid_party'].includes(launch.error?.message ?? '')
  function show(next: Section) {
    setSection(next)
    window.scrollTo(0, 0)
  }
  function start() {
    if (!canLaunch) return
    launch.mutate({ ...saved, lang: t.lang }, {
      onSuccess: (id) => { void navigate(`/games/${id}`, { replace: true }) },
    })
  }
  return (
    <div className="space-y-7">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow flex items-center gap-2"><LockKeyhole className="size-4" /> {t('Réservé au gardien')}</p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            {problem ? t('Modifications non enregistrées') : dirty
              ? <><Spinner /> {t('Enregistrement…')}</> : <><Check className="size-4" /> {t('Dossier enregistré')}</>}
          </p>
        </div>
        <h1 className="font-heading text-4xl leading-tight text-balance wrap-anywhere sm:text-5xl">{story.meta.title}</h1>
      </header>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-y border-gold/40 bg-background/95 py-2 backdrop-blur print:hidden">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('Préparation')}>
          {sections.map(([key, label, Icon]) => (
            <button type="button" className={cn('flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-gold sm:px-3',
              key === section && 'bg-gold/10 text-gold')} key={key} aria-pressed={section === key}
              onClick={() => show(key)}>
              <Icon className="hidden size-4 sm:block" />{label}
            </button>
          ))}
        </div>
        <Button className="min-h-10 w-full sm:w-auto" disabled={dirty || updated}
          onClick={() => {
            if (missing) { show('party'); return }
            launch.reset()
            setConfirm(true)
          }}>
          {missing ? t('Vérifier l’équipe') : <><Play /> {t('Lancer la partie')}</>}
        </Button>
        {problem && (
          <div className="flex w-full flex-wrap items-center gap-3 py-1 text-sm text-gold" role="alert">
            {problem === 'conflict' ? (
              <>
                <p>{t('Ce dossier a changé ailleurs. Copie tes notes avant de recharger la dernière version.')}</p>
                <Button variant="outline" onClick={reload}>{t('Recharger le dossier')}</Button>
              </>
            ) : (
              <>
                <p>{t('Sauvegarde impossible. Tes modifications sont encore visibles ici.')}</p>
                <Button variant="outline" onClick={retry}>{t('Réessayer')}</Button>
              </>
            )}
          </div>
        )}
      </div>
      {updated && (
        <div className="space-y-3 border-l-2 border-gold pl-4">
          <p>{t('Le scénario a changé. Vérifie les scènes, tes annotations et l’équipe avant de jouer.')}</p>
          <Button variant="outline" onClick={() => edit({ storyUpdatedAt: choice.updatedAt })}>{t('J’ai vérifié le scénario')}</Button>
        </div>
      )}
      <a href="#preflight" className="block w-fit text-sm text-gold underline underline-offset-4 lg:hidden">{t('Liste et notes privées')} ↓</a>
      <div className="grid items-start gap-9 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div className="min-w-0 space-y-6">
          {section === 'briefing' && <Briefing story={story} draft={draft} edit={edit} />}
          {section === 'party' && <Party draft={draft} story={story} characters={characters} edit={edit} />}
          {section === 'practice' && <Rehearsal finish={() => {
            edit({ checked: [...new Set([...draft.checked, 'practice'])] })
            show('briefing')
          }} />}
          {section === 'briefing' && (
            <Button variant="outline" className="min-h-11 print:hidden" onClick={() => show('party')}>
              {t('Découvrir mon équipe')} <ArrowRight />
            </Button>
          )}
          {section === 'party' && (
            <Button disabled={missing} variant="outline" className="min-h-11" onClick={() => {
              edit({ checked: [...new Set([...draft.checked, 'party'])] })
              show('practice')
            }}>
              {t('Valider et répéter')} <ArrowRight />
            </Button>
          )}
        </div>
        <SetupPanel story={story} draft={draft} edit={edit} />
      </div>

      <Dialog open={confirm} onOpenChange={(open) => { if (!launch.isPending) setConfirm(open) }}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md" showCloseButton={!launch.isPending}>
          <DialogTitle className="pr-7 text-2xl">{t('Tout le monde est prêt ?')}</DialogTitle>
          <DialogDescription>{t('Chaque prétiré aura sa propre fiche. Les notes resteront privées. Tu pourras inviter les joueurs depuis la partie.')}</DialogDescription>
          <h3 className="font-heading text-xl">{story.meta.title}</h3>
          <p className="font-serif text-lg">{names.join(' · ')}</p>
          <FitAdvice story={story} settings={draft.settings} />
          {launch.error && <p role="alert">{launchConflict
            ? t('Le dossier, le scénario ou l’équipe a changé. Recharge avant de jouer.')
            : t('Lancement interrompu. Réessaie pour retrouver la même partie.')}</p>}
          {launchConflict ? <Button onClick={reload}>{t('Recharger le dossier')}</Button> : (
            <Button disabled={!canLaunch} onClick={start}>
              {launch.isPending ? <Spinner /> : <Play />} {t('Commencer la partie')}
            </Button>
          )}
          <Button variant="ghost" disabled={launch.isPending} onClick={() => { setConfirm(false); show('party') }}>
            {t('Vérifier l’équipe')}
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={blocker.state === 'blocked' && !!problem} onOpenChange={(open) => { if (!open) blocker.reset?.() }}>
        <DialogContent>
          <DialogTitle>{t('Modifications non enregistrées')}</DialogTitle>
          <DialogDescription>{t('Si tu quittes le dossier, tu perdras tes dernières modifications.')}</DialogDescription>
          <Button onClick={() => blocker.reset?.()}>{t('Rester')}</Button>
          <Button variant="outline" onClick={() => blocker.proceed?.()}>{t('Quitter sans enregistrer')}</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function PreparationPage() {
  const t = useT()
  const { id } = useParams()
  const prep = usePreparation('id', id)
  const story = useStory(prep.data?.story_id)
  const characters = useCharacters()
  const [version, setVersion] = useState(0)
  const choice = useMemo(() => story.data && asChoice(story.data), [story.data])
  const reload = async () => {
    const results = await Promise.all([prep.refetch(), ...(prep.data ? [story.refetch()] : []), characters.refetch()])
    if (results.every((result) => !result.error)) setVersion((n) => n + 1)
  }
  if (prep.data?.game_id) return <Navigate to={`/games/${prep.data.game_id}`} replace />
  // Keep the editor mounted during a failed background refresh. A reconnect
  // must not erase the only copy of a note that has yet to reach the database.
  if ((prep.isError && !prep.data) || (story.isError && !story.data) || (characters.isError && !characters.data)) {
    return <LoadingError retry={() => void reload()} />
  }
  if (prep.isPending || (prep.isFetching && !prep.isFetchedAfterMount) || (prep.data && (story.isPending || characters.isPending))) {
    return <Skeleton className="h-64" />
  }
  if (!prep.data || !choice) return (
    <div className="space-y-3">
      <p role="alert">{t('La préparation a changé ou n’est plus disponible.')}</p>
      <Link to="/" className="text-gold underline">{t('Retour à l’accueil')}</Link>
    </div>
  )
  return (
    <>
      {(prep.isError || story.isError || characters.isError) && (
        <p role="alert" className="mb-4 text-gold">{t('Impossible de charger le dossier.')}</p>
      )}
      <Editor key={`${id}:${version}`} prep={prep.data} choice={choice} characters={characters.data ?? []} reload={() => void reload()} />
    </>
  )
}
