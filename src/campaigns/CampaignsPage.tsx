// `/campaigns` and `/campaigns/:id`: the games played together, with a recap to share and private notes.
import { ArrowLeft, Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import { CopyText, Panel } from '@/theme/Panel'
import { useCampaigns, useCreateCampaign, useDeleteCampaign, useEditGame, type CampaignGame } from './api'

function useFail() {
  const t = useT()
  return () => toast.error(t('Enregistrement impossible. Réessaie.'))
}

function GameEntry({ game, inCampaign }: { game: CampaignGame; inCampaign: boolean }) {
  const t = useT()
  const fail = useFail()
  const edit = useEditGame()
  // Only what the keeper changed here: a text saved elsewhere shows until they type.
  const [recap, setRecap] = useState<string>()
  const [notes, setNotes] = useState<string>()
  const dirty = (recap !== undefined && recap !== game.recap) || (notes !== undefined && notes !== game.keeperNotes)
  const save = () => edit.mutate(
    { id: game.id, ...(recap === undefined ? {} : { recap }), ...(notes === undefined ? {} : { keeper_notes: notes }) },
    { onSuccess: () => { setRecap(undefined); setNotes(undefined); toast.success(t('Résumé enregistré.')) }, onError: fail },
  )
  return (
    <article className="flex flex-col gap-3 border-l-2 border-gold/45 pl-4">
      <p className="eyebrow">{t.date(game.createdAt)} · {game.finishedAt ? t('Terminée') : t('En cours')}</p>
      <h3 className="font-heading text-2xl wrap-anywhere">{game.title ?? t('Histoire supprimée')}</h3>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        {t('Résumé pour le groupe')}
        <Textarea rows={4} maxLength={60000} className="font-serif text-lg text-foreground md:text-lg" value={recap ?? game.recap}
          placeholder={t('Ce que les investigateurs ont vécu et découvert…')} onChange={(e) => setRecap(e.target.value)} />
      </label>
      <details open={!!game.keeperNotes || notes !== undefined}>
        <summary className="cursor-pointer text-sm text-gold">{t('Mes notes privées')}</summary>
        <Textarea rows={3} maxLength={120000} className="mt-2 font-serif text-lg md:text-lg" aria-label={t('Mes notes privées')} value={notes ?? game.keeperNotes}
          onChange={(e) => setNotes(e.target.value)} />
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!dirty || edit.isPending} onClick={save}>{t('Enregistrer')}</Button>
        {game.recap && !dirty && <CopyText value={game.recap} label={t('Copier le résumé')} />}
        {!game.finishedAt && (
          <Button size="sm" variant="outline" render={<Link to={`/games/${game.id}`} />} nativeButton={false}><Play /> {t('Reprendre')}</Button>
        )}
        <Button size="sm" variant="ghost" disabled={edit.isPending}
          onClick={() => edit.mutate({ id: game.id, finished_at: game.finishedAt ? null : new Date().toISOString() }, { onError: fail })}>
          {game.finishedAt ? t('Rouvrir la partie') : t('Marquer comme terminée')}
        </Button>
        {inCampaign && (
          <Button size="sm" variant="ghost" disabled={edit.isPending || dirty} onClick={() => edit.mutate({ id: game.id, campaign_id: null }, { onError: fail })}>
            {t('Retirer de la campagne')}
          </Button>
        )}
      </div>
    </article>
  )
}

function Campaign({ id, title, games }: { id: string; title: string; games: CampaignGame[] }) {
  const t = useT()
  const fail = useFail()
  const navigate = useNavigate()
  const edit = useEditGame()
  const remove = useDeleteCampaign()
  const [confirm, setConfirm] = useState(false)
  const own = games.filter((g) => g.campaignId === id)
  const free = games.filter((g) => !g.campaignId)
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link to="/campaigns" className="eyebrow flex items-center gap-1 text-gold"><ArrowLeft className="size-3" /> {t('Campagnes')}</Link>
        <h1 className="font-heading text-4xl wrap-anywhere">{title}</h1>
      </header>
      {own.map((g) => <GameEntry key={g.id} game={g} inCampaign />)}
      {!own.length && <p className="font-serif text-lg text-muted-foreground italic">{t('Aucune partie dans cette campagne pour l’instant.')}</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-gold/30 pt-4">
        {free.length > 0 && (
          <NativeSelect aria-label={t('Ajouter une partie')} value="" disabled={edit.isPending}
            onChange={(e) => e.target.value && edit.mutate({ id: e.target.value, campaign_id: id }, { onError: fail })}>
            <NativeSelectOption value="">{t('Ajouter une partie')}</NativeSelectOption>
            {free.map((g) => <NativeSelectOption key={g.id} value={g.id}>{g.title ?? t('Histoire supprimée')} · {t.date(g.createdAt)}</NativeSelectOption>)}
          </NativeSelect>
        )}
        {confirm ? (
          <>
            <span className="text-sm">{t('Supprimer la campagne ? Ses parties sont conservées.')}</span>
            <Button size="sm" variant="destructive" disabled={remove.isPending}
              onClick={() => remove.mutate(id, { onSuccess: () => navigate('/campaigns'), onError: fail })}>{t('Supprimer')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>{t('Annuler')}</Button>
          </>
        ) : <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>{t('Supprimer la campagne')}</Button>}
      </div>
    </div>
  )
}

export function CampaignsPage() {
  const t = useT()
  const { id } = useParams()
  const navigate = useNavigate()
  const fail = useFail()
  const { data, isError, refetch } = useCampaigns()
  const create = useCreateCampaign()
  const [title, setTitle] = useState('')
  if (isError) return <Button variant="outline" onClick={() => void refetch()}>{t('Réessayer')}</Button>
  if (!data) return <Skeleton className="h-64" />
  const open = data.campaigns.find((c) => c.id === id)
  if (open) return <Campaign key={open.id} id={open.id} title={open.title} games={data.games} />
  const free = data.games.filter((g) => !g.campaignId).reverse()
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-4xl">{t('Campagnes')}</h1>
        <p className="max-w-2xl font-serif text-lg text-muted-foreground">{t('Regroupe les parties d’un même groupe et garde un résumé de chacune.')}</p>
      </header>
      <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-4">
          {data.campaigns.map((c) => (
            <Link key={c.id} to={`/campaigns/${c.id}`} className="flex flex-col border-t border-gold/35 pt-3 hover:text-gold">
              <span className="font-heading text-2xl wrap-anywhere">{c.title}</span>
              <span className="text-sm text-muted-foreground">{t.n(data.games.filter((g) => g.campaignId === c.id).length, '{n} partie', '{n} parties')}</span>
            </Link>
          ))}
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault()
            if (title.trim()) create.mutate(title, { onSuccess: (newId) => navigate(`/campaigns/${newId}`), onError: fail })
          }}>
            <Input value={title} maxLength={140} aria-label={t('Nom de la nouvelle campagne')} placeholder={t('Nom de la nouvelle campagne')} onChange={(e) => setTitle(e.target.value)} />
            <Button type="submit" disabled={!title.trim() || create.isPending}><Plus /> {t('Créer')}</Button>
          </form>
        </div>
        <Panel title={t('Parties hors campagne')}>
          {free.length ? free.map((g) => <GameEntry key={g.id} game={g} inCampaign={false} />)
            : <p className="font-serif text-lg text-muted-foreground italic">{t('Aucune.')}</p>}
        </Panel>
      </div>
    </div>
  )
}
