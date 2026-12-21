import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { LastingChanges } from '@/characters/LastingChanges'
import { useCharacters } from '@/characters/api'
import { useT, type T } from '@/i18n/t'
import { Section, CopyText } from '@/sessions/Common'
import { newDraft } from '@/preparation/model'
import { PREGENS } from '@/characters/pregens/pregens'
import { readStory } from '@/preparation/story'
import { useMarketplaceStories, useMyStories } from '@/stories/api'
import { useOutlines } from '@/writing/api'
import type { Campaign, History, Kind, Thread } from './model'
import type { Write } from './api'

export type CampaignActions = { campaign: Campaign; value: History; run: Write<History>; busy: boolean }
export function Members({ value, run, busy, campaign }: CampaignActions) {
  const t = useT()
  const sheets = useCharacters()
  const [picked, pick] = useState('')
  const [name, type] = useState('')
  const [replace, set] = useState('')
  const [leave, ask] = useState('')
  const [copy, select] = useState('')
  const [title, rename] = useState('')
  const active = value.members.filter((m) => !m.left)
  const choices = sheets.data?.filter((s) => !active.some((m) => m.character === s.id)) ?? []
  return (
    <Section title={campaign.name}>
      <p>
        {t(
          'Les changements d’équipe concernent toutes les campagnes de ce groupe. Les fiches historiques sont conservées.',
        )}
      </p>
      {active.map((m) => (
        <article key={m.id} className="space-y-2 border-b border-gold/20 pb-4">
          <h4 className="font-heading text-xl">
            {m.investigator ?? t('Personnage introuvable')} · {m.name}
          </h4>
          <LastingChanges data={sheets.data?.find((s) => s.id === m.character)?.data} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                set(m.id)
                type(m.name)
                pick('')
              }}
            >
              {t('Remplacer l’investigateur')}
            </Button>
            {m.character && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  select(m.character!)
                  rename(m.investigator ?? '')
                }}
              >
                {t('Copie indépendante')}
              </Button>
            )}
            {leave === m.id ? (
              <>
                <Button
                  size="sm"
                  disabled={busy}
                  variant="destructive"
                  onClick={() => run('leave', { member: m.id })}
                >
                  {t('Confirmer le départ')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => ask('')}>
                  {t('Annuler')}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => ask(m.id)}>
                {t('Retirer du groupe')}
              </Button>
            )}
          </div>
          {copy === m.character && (
            <div className="flex flex-wrap gap-3">
              <Input
                aria-label={t('Nom de la copie')}
                value={title}
                onChange={(e) => rename(e.target.value)}
                maxLength={80}
              />
              <Button
                disabled={!title.trim() || busy}
                onClick={async () => {
                  if (await run('copy', { character: copy, name: title })) select('')
                }}
              >
                {t('Copier la fiche')}
              </Button>
              <Button variant="outline" onClick={() => select('')}>
                {t('Annuler')}
              </Button>
            </div>
          )}
        </article>
      ))}
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await run(replace ? 'replace' : 'join', { member: replace || undefined, name, character: picked })) {
            set('')
            type('')
            pick('')
          }
        }}
      >
        <h4 className="font-heading text-xl">
          {replace
            ? t('Remplacer {name}', { name: active.find((m) => m.id === replace)?.investigator ?? '—' })
            : t('Nouvelle place')}
        </h4>
        <label className="block text-sm">
          {t('Pseudonyme du joueur')}
          <Input maxLength={80} required value={name} onChange={(e) => type(e.target.value)} />
        </label>
        <NativeSelect
          className="w-full"
          aria-label={t('Fiche à associer')}
          value={picked}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">{t('Choisir une fiche')}</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.data.occupation} · {c.id.slice(0, 6)}
            </option>
          ))}
        </NativeSelect>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!name.trim() || !picked || busy} type="submit">
            {replace ? t('Confirmer le remplacement') : t('Ajouter au groupe')}
          </Button>
          {replace && (
            <Button
              variant="ghost"
              onClick={() => {
                set('')
                type('')
              }}
            >
              {t('Annuler')}
            </Button>
          )}
          <Link className="text-sm text-gold underline" to="/characters/new">
            {t('Créer un investigateur')} →
          </Link>
        </div>
      </form>
      {value.members
        .filter((m) => m.left)
        .map((m) => (
          <details key={m.id} className="border-t border-gold/30 pt-3">
            <summary className="cursor-pointer text-muted-foreground">
              {m.name} · {m.investigator} · {t.date(m.left!)}
            </summary>
            <p className="my-2">{t('Fiche au départ')}</p>
            <pre className="text-sm whitespace-pre-wrap">{JSON.stringify(m.archived, null, 2)}</pre>
          </details>
        ))}
    </Section>
  )
}

function labels(t: T): Record<Kind, string> {
  return {
    person: t('Personne'),
    place: t('Lieu'),
    lead: t('Question ouverte'),
    consequence: t('Conséquence'),
    clock: t('Compte à rebours'),
  }
}
const fresh: Thread = {
  id: '',
  title: '',
  body: '',
  progress: 0,
  kind: 'lead',
  visibility: 'private',
  closed: false,
}

export function World({ value, run, busy, campaign }: CampaignActions) {
  const t = useT()
  const names = labels(t)
  const [entry, set] = useState<Thread>()
  const [base, remember] = useState(campaign.version)
  const edit = (row: Thread) => {
    set(row)
    remember(campaign.version)
  }
  return (
    <Section title={t('Le monde de la campagne')}>
      <p>
        {t(
          'Les pistes sont privées par défaut. Les éléments du groupe peuvent être copiés pour les joueurs après relecture.',
        )}
      </p>
      {!entry && <Button onClick={() => edit(fresh)}>{t('Nouvelle piste')}</Button>}
      {entry && (
        <form
          className="space-y-3 border border-gold/30 bg-card p-4"
          onSubmit={async (e) => {
            e.preventDefault()
            const { id, ...fields } = entry
            if (await run('thread', { ...fields, version: base, thread: id || undefined })) set(undefined)
          }}
        >
          <NativeSelect
            aria-label={t('Nature de la piste')}
            disabled={!!entry.id}
            value={entry.kind}
            onChange={(e) => set({ ...entry, kind: e.target.value as Kind })}
          >
            {Object.entries(names).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </NativeSelect>
          <label className="block text-sm">
            {t('Titre de la piste')}
            <Input
              value={entry.title}
              maxLength={120}
              onChange={(e) => set({ ...entry, title: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            {t('Ce qui reste en jeu')}
            <Textarea
              maxLength={3000}
              value={entry.body}
              onChange={(e) => set({ ...entry, body: e.target.value })}
            />
          </label>
          {entry.kind === 'clock' && (
            <label className="block">
              {names.clock} · {entry.progress}/12
              <input
                className="block w-full accent-gold"
                type="range"
                min={0}
                max={12}
                value={entry.progress}
                onChange={(e) => set({ ...entry, progress: Number(e.target.value) })}
              />
            </label>
          )}
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={entry.closed}
              onChange={(e) => set({ ...entry, closed: e.target.checked })}
            />
            {t('Piste résolue')}
          </label>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={entry.visibility === 'group'}
              onChange={(e) => set({ ...entry, visibility: e.target.checked ? 'group' : 'private' })}
            />
            {t('Ce texte peut être montré aux joueurs')}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!entry.title.trim() || busy || base !== campaign.version}>
              {t('Enregistrer')}
            </Button>
            <Button variant="ghost" onClick={() => set(undefined)}>
              {t('Annuler')}
            </Button>
          </div>
        </form>
      )}
      {value.threads.map((w) => (
        <article key={w.id} className="space-y-2 border-t border-gold/25 pt-4">
          <p className="eyebrow">
            {names[w.kind]} · {w.visibility === 'private' ? t('Privé') : t('Toute la table')}
            {w.closed ? ' · ' + t('Piste résolue') : ''}
          </p>
          <h4 className="font-heading text-xl">{w.title}</h4>
          <p className="font-serif text-lg whitespace-pre-wrap">{w.body}</p>
          {w.kind === 'clock' && (
            <p>
              <progress max={12} value={w.progress} className="accent-gold" /> {w.progress}/12
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!!entry} onClick={() => edit(w)}>
              {t('Modifier')}
            </Button>
            {w.visibility === 'group' && <CopyText value={w.title + '\n' + w.body} />}
          </div>
        </article>
      ))}
    </Section>
  )
}

export function Continue({ campaign, value, run, busy }: CampaignActions) {
  const t = useT()
  const navigate = useNavigate()
  const library = useMarketplaceStories()
  const mine = useMyStories()
  const books = useOutlines()
  const [picked, choose] = useState<string[]>([])
  const [story, set] = useState('')
  const [recap, attach] = useState('')
  const [draft, write] = useState('')
  const [preview, ask] = useState(false)
  const members = value.members.filter((m) => m.character && !m.left)
  const [omit, skip] = useState<string[]>([])
  const party = members.filter((m) => !omit.includes(m.id)).map((m) => m.character!)
  const stories = [...(mine.data ?? []), ...(library.data ?? [])]
  const selected = stories.find((r) => r.id === story)
  const history = value.games.filter((g) => g.campaign === campaign.id)
  const recaps = history.flatMap((g) =>
    g.sessions.flatMap((s) => (s.recap ? [{ ...s.recap, title: g.title, date: s.date }] : [])),
  )
  const ed = recaps.find((r) => r.id === recap)
  async function prepare() {
    const book = readStory(selected?.content)
    if (!selected || !book || !party.length) return
    const base = newDraft(
      book,
      { players: party.length, experience: 'some', venue: 'table', tone: 'classic', hours: 0 },
      selected.updated_at,
    )
    const result = await run('prepare', {
      threads: picked,
      story,
      draft: { ...base, party },
      recap: ed?.id,
      preview: ed?.body,
      confirm: !!ed,
    })
    if (result?.target) void navigate('/prepare/' + result.target)
  }
  return (
    <div className="space-y-7">
      {value.preparations.map((p) => (
        <Link className="block text-gold underline" key={p.id} to={'/prepare/' + p.id}>
          {t('Préparation')} · {p.title} →
        </Link>
      ))}
      <Section title={t('Pistes à emporter')}>
        {value.threads
          .filter((w) => !w.closed)
          .map((w) => (
            <label key={w.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={picked.includes(w.id)}
                onChange={(e) => choose(e.target.checked ? [...picked, w.id] : picked.filter((id) => id !== w.id))}
              />
              <span>
                {w.title} · {w.visibility === 'private' ? t('Privé') : t('Toute la table')}
                {picked.includes(w.id) && <small className="block whitespace-pre-wrap">{w.body}</small>}
              </span>
            </label>
          ))}
        {!value.threads.some((w) => !w.closed) && <p>{t('Aucune piste ouverte pour le moment.')}</p>}
        <p className="text-sm">
          {t('Ces références restent dans les notes privées. Elles n’entrent pas dans le texte du scénario.')}
        </p>
        {!!picked.length && !!books.data?.length && (
          <>
            <NativeSelect
              className="w-full"
              aria-label={t('Mes manuscrits')}
              value={draft}
              onChange={(e) => write(e.target.value)}
            >
              <option value="">{t('Mes manuscrits')}</option>
              {books.data.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </NativeSelect>
            <Button
              disabled={!draft || busy}
              variant="outline"
              onClick={async () => {
                if ((await run('write', { manuscript: draft, threads: picked }))?.target)
                  void navigate('/write/' + draft)
              }}
            >
              {t('Ajouter aux notes de l’atelier')}
            </Button>
          </>
        )}
      </Section>
      <Section title={t('Enquête suivante')}>
        <NativeSelect
          className="w-full"
          value={story}
          aria-label={t('Enquête suivante')}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">{t('Choisir une histoire')}</option>
          {stories.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title} · {r.content.meta.lang}
            </option>
          ))}
        </NativeSelect>
        {!members.length && <p>{t('Ajoute les investigateurs du groupe avant de préparer la suite.')}</p>}
        {members.map((m) => (
          <label className="flex min-h-9 items-center gap-2" key={m.id}>
            <input
              type="checkbox"
              checked={!omit.includes(m.id)}
              onChange={(e) => skip(e.target.checked ? omit.filter((x) => x !== m.id) : [...omit, m.id])}
            />
            {m.investigator} · {m.name}
          </label>
        ))}
        {!!recaps.length && (
          <NativeSelect
            className="w-full"
            value={recap}
            aria-label={t('Résumé pour l’accueil')}
            onChange={(e) => {
              attach(e.target.value)
              ask(false)
            }}
          >
            <option value="">{t('Ne pas envoyer de résumé')}</option>
            {recaps.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} · {t.date(r.date)} · v{r.version}
              </option>
            ))}
          </NativeSelect>
        )}
        {ed && (
          <>
            <p className="border border-gold/40 p-4 font-serif text-lg whitespace-pre-wrap">{ed.body}</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={preview} onChange={(e) => ask(e.target.checked)} />
              {t('Remettre cette version à toute la table lors de l’ouverture de la prochaine séance.')}
            </label>
          </>
        )}
        <Button
          disabled={busy || !selected || !party.length || party.length > PREGENS.length || (!!ed && !preview)}
          onClick={prepare}
        >
          {t('Préparer la suite')}
        </Button>
      </Section>
    </div>
  )
}
