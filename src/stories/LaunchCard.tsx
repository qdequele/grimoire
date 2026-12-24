import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { CharacterWizardPage } from '@/characters/wizard/CharacterWizardPage'
// The one way to start a game: choose the investigators on the story's page, then play. Notes are
// optional; "Garder pour plus tard" keeps both until the evening (keeper_preparations).
import { Play, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useCharacters } from '@/characters/api'
import { PREGENS, pregenData } from '@/characters/pregens/pregens'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import { track } from '@/lib/analytics'
import { useKeepPreparation, useLaunch, useOpenPreparation, type Preparation } from '@/preparation/api'
import { draftOf } from '@/preparation/model'
import type { StoryRow } from './api'

const MAX_PARTY = 12

function Choice({ id, name, detail, checked, disabled, toggle }: {
  id: string; name: string; detail?: string; checked: boolean; disabled: boolean; toggle: () => void
}) {
  return (
    <Field orientation="horizontal">
      <input id={`party-${id}`} type="checkbox" className="size-4 accent-primary" checked={checked} disabled={disabled} onChange={toggle} />
      <FieldLabel htmlFor={`party-${id}`} className="font-normal">
        {name}
        {detail && <span className="text-muted-foreground"> · {detail}</span>}
      </FieldLabel>
    </Field>
  )
}

function Form({ story, open }: { story: StoryRow; open: Preparation | null }) {
  const t = useT()
  const navigate = useNavigate()
  const characters = useCharacters()
  const launch = useLaunch()
  const keep = useKeepPreparation()
  const [creating, setCreating] = useState(false)
  const [party, setParty] = useState<string[]>(open?.draft.party ?? [])
  const [notes, setNotes] = useState(open?.draft.notes.general ?? '')
  // An investigator deleted since the draft was kept no longer counts.
  const known = new Set([...(characters.data ?? []).map((c) => c.id), ...PREGENS.map((p) => `p:${p.id}`)])
  const chosen = party.filter((id) => known.has(id))
  const toggle = (id: string) => setParty(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  const busy = launch.isPending || keep.isPending
  const draft = () => draftOf(chosen, notes, story.updated_at, open?.draft)
  const fail = (e: Error) => toast.error(
    e.message === 'preparation_changed' ? t('Cette préparation a changé dans un autre onglet. Recharge la page.')
    : e.message === 'story_changed' ? t('L’histoire vient de changer. Recharge la page avant de jouer.')
    : e.message === 'no_opening_scene' ? t('Cette histoire n’a encore aucune scène.')
    : t('Lancement interrompu. Réessaie.'))
  const row = (id: string, name: string, detail?: string) => (
    <Choice key={id} id={id} name={name} detail={detail} checked={chosen.includes(id)}
      disabled={busy || (chosen.length >= MAX_PARTY && !chosen.includes(id))} toggle={() => toggle(id)} />
  )
  const mine = characters.data ?? []
  // One already added to the account is listed with the keeper's own, where their progress is.
  const names = new Set(mine.map((c) => c.data.name))
  const ready = PREGENS.filter((p) => !names.has(p.name) || chosen.includes(`p:${p.id}`))
  return (
    <CardContent className="flex flex-col gap-4">
      {mine.length > 0
        ? <div className="flex flex-col gap-2">{mine.map((c) => row(c.id, c.data.name, c.data.occupation && t(c.data.occupation)))}</div>
        : <p className="text-sm text-muted-foreground">{t("Tu n'as pas encore d'investigateur.")}</p>}
      <details open={!mine.length || chosen.some((id) => id.startsWith('p:'))}>
        <summary className="cursor-pointer text-sm text-gold">{t('Investigateurs prêts à jouer')}</summary>
        <div className="flex flex-col gap-2 pt-3">{ready.map((p) => row(`p:${p.id}`, p.name, pregenData(p, t.lang).occupation))}</div>
      </details>
      <Button variant="outline" disabled={busy || chosen.length >= MAX_PARTY || !characters.data} onClick={() => setCreating(true)}>
        <UserPlus data-icon="inline-start" />
        {t('Créer un investigateur')}
      </Button>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[92svh] overflow-y-auto overscroll-contain p-6 sm:max-w-5xl">
          <DialogTitle className="sr-only">{t('Nouvel investigateur')}</DialogTitle>
          {creating && <CharacterWizardPage onCreated={id => {
            setParty([...chosen, id])
            setCreating(false)
          }} />}
        </DialogContent>
      </Dialog>
      <details open={!!notes}>
        <summary className="cursor-pointer text-sm text-gold">{t('Mes notes de préparation (facultatif)')}</summary>
        <Textarea className="mt-3" rows={5} maxLength={3000} value={notes} aria-label={t('Mes notes de préparation')}
          placeholder={t('Une intention, un indice à déplacer, une voix à essayer…')} onChange={(e) => setNotes(e.target.value)} />
        <p className="pt-1 text-xs text-muted-foreground">{t('Tu les retrouveras dans le Guide pendant la partie. Les joueurs ne les voient pas.')}</p>
      </details>
      <Button disabled={!chosen.length || busy} onClick={() => launch.mutate(
        { storyId: story.id, draft: draft(), open, lang: t.lang },
        {
          onSuccess: (id) => {
            track('game_started', { story_id: story.id, party_size: chosen.length, has_notes: !!notes.trim() })
            navigate(`/games/${id}`)
          },
          onError: fail,
        },
      )}>
        {launch.isPending ? <Spinner data-icon="inline-start" /> : <Play data-icon="inline-start" />}
        {t('Lancer la partie')}
      </Button>
      <Button variant="ghost" disabled={!chosen.length || busy} onClick={() => keep.mutate(
        { storyId: story.id, draft: draft(), open },
        { onSuccess: () => toast.success(t('Gardé. Tu retrouveras ce groupe et tes notes ici.')), onError: fail },
      )}>
        {t('Garder pour plus tard')}
      </Button>
    </CardContent>
  )
}

export function LaunchCard({ story }: { story: StoryRow }) {
  const t = useT()
  const open = useOpenPreparation(story.id)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Lancer une partie')}</CardTitle>
        <CardDescription>{t('Choisis les investigateurs de la table.')}</CardDescription>
      </CardHeader>
      {open.isPending
        ? <CardContent><Skeleton className="h-40" /></CardContent>
        : <Form key={`${open.data?.id}:${open.data?.revision}`} story={story} open={open.data ?? null} />}
    </Card>
  )
}
