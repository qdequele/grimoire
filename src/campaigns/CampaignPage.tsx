import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import { Section, Tabs } from '@/sessions/Common'
import { useChronicle, type Write } from './api'
import { Continue, Members, World, type CampaignActions } from './Continuity'
import { Meetings } from './Meetings'
import type { Chapter, History } from './model'

function HistoryList({ games }: { games: Chapter[] }) {
  const t = useT()
  return (
    <div className="space-y-5">
      {games.map((g) => (
        <article key={g.id} className="space-y-3 border-l-2 border-gold/45 pl-4">
          <p className="eyebrow">
            {g.end ? t('Enquête terminée') : t('Parties en cours')} · {t.date(g.updated)}
          </p>
          <h3 className="font-heading text-2xl">{g.title}</h3>
          <p className="text-sm text-muted-foreground">{g.party.map((p) => p.name).join(' · ')}</p>
          {g.sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <p>
                {t.date(s.date)} · {Math.round(s.elapsed / 60)} min {s.recap ? ' · v' + s.recap.version : ''}
              </p>
              {s.end && (
                <Link className="text-gold underline underline-offset-4" to={'/evening/' + s.id}>
                  {t('Revoir la séance')} →
                </Link>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-4 text-sm">
            {!g.end && (
              <Link className="text-gold underline" to={'/games/' + g.id}>
                {t('Reprendre la partie')}
              </Link>
            )}
            <Link className="text-gold underline" to={'/kit/' + g.id}>
              {t('Télécharger pour ce soir')}
            </Link>
          </div>
        </article>
      ))}
    </div>
  )
}

function Home({ value, busy, run }: { value: History; busy: boolean; run: Write<History> }) {
  const t = useT()
  const navigate = useNavigate()
  const [title, type] = useState('')
  const [name, edit] = useState('')
  const [group, pick] = useState('')
  const groups = new Map(value.campaigns.map((c) => [c.group, c.name]))
  const [id] = useState(() => crypto.randomUUID())
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="eyebrow">{t('Écran du gardien')}</p>
        <h1 className="font-heading text-4xl sm:text-5xl">{t('Campagnes et séances')}</h1>
        <p className="max-w-2xl font-serif text-xl text-muted-foreground">
          {t('Retrouve les dernières décisions du groupe, prépare un résumé ou choisis la prochaine enquête.')}
        </p>
      </header>
      <div className="grid items-start gap-8 md:grid-cols-[1fr_1.15fr] md:gap-14">
        <div className="space-y-6">
          {value.campaigns.map((c) => (
            <Link
              className="block space-y-1 border-t border-gold/35 pt-4 hover:text-gold"
              key={c.id}
              to={'/campaigns/' + c.id}
            >
              <p className="eyebrow">
                {c.name} · {t('{n} enquêtes', { n: value.games.filter((g) => g.campaign === c.id).length })}
              </p>
              <h2 className="font-heading text-3xl">{c.title} →</h2>
            </Link>
          ))}
          <form
            className="space-y-4 border border-gold/30 bg-card p-5"
            onSubmit={async (e) => {
              e.preventDefault()
              const created = await run('create', { id, title, name, group: group || undefined })
              if (created) void navigate('/campaigns/' + id)
            }}
          >
            <h2 className="font-heading text-2xl">{t('Nouvelle campagne')}</h2>
            <label className="block text-sm">
              {t('Titre de la campagne')}
              <Input required maxLength={140} value={title} onChange={(e) => type(e.target.value)} />
            </label>
            {groups.size > 0 && (
              <NativeSelect
                className="w-full"
                aria-label={t('Groupe')}
                value={group}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">{t('Nouveau groupe')}</option>
                {[...groups].map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            )}
            {!group && (
              <label className="block text-sm">
                {t('Nom du groupe')}
                <Input required value={name} onChange={(e) => edit(e.target.value)} maxLength={90} />
              </label>
            )}
            <Button type="submit" disabled={busy || !title.trim() || (!group && !name.trim())}>
              {t('Créer la campagne')}
            </Button>
          </form>
        </div>
        <Section title={t('Historique des parties')}>
          <HistoryList games={value.games} />
          {!value.games.length && (
            <Link className="text-gold underline" to="/first-game">
              {t('Nouvelle partie')} →
            </Link>
          )}
        </Section>
      </div>
    </div>
  )
}

type Tab = 'games' | 'people' | 'world' | 'continue' | 'dates'
function Campaign(props: CampaignActions) {
  const t = useT()
  const { campaign, value, busy, run } = props
  const [tab, set] = useState<Tab>('games')
  const [picked, pick] = useState('')
  const games = value.games
    .filter((g) => g.campaign === campaign.id)
    .sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
  const options = value.games.filter((g) => !g.campaign)
  const game = options.find((g) => g.id === picked)
  return (
    <article className="mx-auto max-w-4xl space-y-7 wrap-anywhere">
      <header className="space-y-3">
        <Link to="/campaigns" className="eyebrow text-gold">
          ← {t('Campagnes et séances')}
        </Link>
        <h1 className="font-heading text-4xl sm:text-5xl">{campaign.title}</h1>
        <p className="font-serif text-xl text-muted-foreground">{campaign.name}</p>
      </header>
      <Tabs<Tab>
        choices={[
          ['games', t('Enquêtes')],
          ['people', t('Groupe')],
          ['world', t('Pistes')],
          ['continue', t('Préparer la suite')],
          ['dates', t('Calendrier')],
        ]}
        value={tab}
        set={set}
      />
      {tab === 'games' && (
        <div className="grid items-start gap-7 md:grid-cols-[1fr_1.1fr]">
          <div className="space-y-4">
            <HistoryList games={games} />
            {!games.length && (
              <p>{t('Associe une ancienne partie ou compose ton groupe pour préparer une nouvelle enquête.')}</p>
            )}
          </div>
          {options.length > 0 && (
            <Section title={t('Associer une partie')}>
              <NativeSelect
                className="w-full"
                aria-label={t('Associer une partie')}
                value={picked}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">—</option>
                {options.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} · {t.date(g.updated)} · {g.id.slice(0, 6)}
                  </option>
                ))}
              </NativeSelect>
              {game && (
                <>
                  <HistoryList games={[game]} />
                  <p className="text-sm">
                    {t('Seul l’historique sera associé. Choisis ensuite les investigateurs qui continueront.')}
                  </p>
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      if (await run('attach', { game: game.id, confirm: true })) pick('')
                    }}
                  >
                    {t('Associer cet historique')}
                  </Button>
                </>
              )}
            </Section>
          )}
        </div>
      )}
      {tab === 'people' && <Members {...props} />}
      {tab === 'world' && <World {...props} />}
      {tab === 'continue' && <Continue {...props} />}
      {tab === 'dates' && <Meetings id={campaign.id} />}
    </article>
  )
}

export function CampaignPage() {
  const { id } = useParams()
  const t = useT()
  const { value, busy, pending, run, error, refresh } = useChronicle(id)
  const campaign = value?.campaigns.find((c) => c.id === id)
  const submit: Write<History> = (action, data) => run(action, { version: campaign?.version, ...data })
  if (pending) return <p>{t('Ouverture de la séance…')}</p>
  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="space-y-2 border-l-2 border-gold pl-3">
          <p>
            {error === '23505'
              ? t('Une préparation ou une association existe déjà. Vérifie le dossier.')
              : t('Cette campagne a changé ou n’est plus disponible. Recharge son historique.')}
          </p>
          <Button variant="outline" onClick={refresh}>
            {t('Actualiser')}
          </Button>
        </div>
      )}
      {value &&
        (campaign ? (
          <Campaign key={campaign.id} campaign={campaign} run={submit} value={value} busy={busy} />
        ) : (
          <Home value={value} run={run} busy={busy} />
        ))}
    </div>
  )
}
