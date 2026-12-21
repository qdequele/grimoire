import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useBeforeUnload, useBlocker, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { Discord, discordEnabled } from '@/sessions/Discord'
import { useT } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import { CopyText, Section, Tabs } from '@/sessions/Common'
import { printText } from '@/writing/print'
import { useReview, type Write } from './api'
import { Progress } from './Development'
import type { Review, SharedRecap } from './model'

function Recipient({ body }: { body: string }) {
  const t = useT()
  return (
    <article className="space-y-4 border border-gold/35 bg-card p-5 wrap-anywhere sm:p-8">
      <h2 className="eyebrow">{t('Résumé de la séance')}</h2>
      <p className="font-serif text-xl leading-relaxed whitespace-pre-wrap">{body}</p>
    </article>
  )
}

export function RecapPage() {
  const { token = '' } = useParams()
  const t = useT()
  const query = useQuery({
    queryKey: ['recap', token],
    gcTime: 0,
    retry: false,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data } = await supabase.rpc('read_recap', { p_token: token }).throwOnError()
      return data as unknown as SharedRecap | null
    },
  })
  const recap = query.data
  const [expired, setExpired] = useState<string>()
  const expires = recap?.expires
  useEffect(() => {
    if (!expires) return
    let timer: number
    function check() {
      const remaining = Date.parse(expires!) - Date.now()
      if (remaining > 0) timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647))
      else setExpired(expires)
    }
    check()
    return () => window.clearTimeout(timer)
  }, [expires])
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 sm:py-14">
      <h1 className="font-heading text-3xl text-gold">Grimoire</h1>
      {recap && !query.error && recap.expires !== expired ? (
        <>
          <Recipient body={recap.body} />
          <CopyText value={recap.body} />
        </>
      ) : (
        <p>{query.isPending ? t('Ouverture de la séance…') : t('Le résumé n’est plus disponible.')}</p>
      )}
    </main>
  )
}

function Approved({ item, run, busy }: { item: Review; run: Write<Review>; busy: boolean }) {
  const t = useT()
  const [picked, set] = useState('')
  const [days, change] = useState(7)
  const [target, choose] = useState('')
  const ed = item.editions.find((x) => x.id === picked) ?? item.editions[0]
  if (!ed) return <p>{t('Approuve d’abord une version pour le groupe.')}</p>
  return (
    <Section title={t('Versions approuvées')}>
      <NativeSelect
        className="w-full"
        aria-label={t('Versions approuvées')}
        value={ed.id}
        onChange={(e) => {
          set(e.target.value)
          choose('')
        }}
      >
        {item.editions.map((v) => (
          <option key={v.id} value={v.id}>
            v{v.version} · {t.date(v.created)}
          </option>
        ))}
      </NativeSelect>
      <Recipient body={ed.body} />
      <div className="flex flex-wrap gap-2">
        <CopyText value={ed.body} />
        <Button variant="outline" onClick={() => printText(t('Résumé de la séance'), ed.body)}>
          {t('Imprimer')}
        </Button>
        <Button variant="outline" onClick={() => choose('link')}>
          {t('Créer un lien temporaire')}
        </Button>
        {item.target && (
          <Button variant="outline" onClick={() => choose('table')}>
            {t('Séance en cours')}
          </Button>
        )}
      </div>
      {target && (
        <div className="space-y-3 border-l border-gold pl-4">
          {target === 'link' ? (
            <>
              <p>{t('Toute personne qui reçoit ce lien pourra lire et conserver ce résumé.')}</p>
              <NativeSelect
                aria-label={t('Durée du lien')}
                value={days}
                onChange={(e) => change(Number(e.target.value))}
              >
                {[1, 3, 7, 30].map((n) => (
                  <option key={n} value={n}>
                    {t('{n} jours', { n })}
                  </option>
                ))}
              </NativeSelect>
            </>
          ) : (
            <p>{t('Cette version sera remise à tous les joueurs de la séance en cours.')}</p>
          )}
          <Button
            disabled={busy}
            onClick={async () => {
              const result = await run(target, {
                edition: ed.id,
                days,
                preview: ed.body,
                target: item.target,
                title: t('Résumé de la séance'),
              })
              if (result) choose('')
            }}
          >
            {t('Confirmer')}
          </Button>
          <Button variant="ghost" onClick={() => choose('')}>
            {t('Annuler')}
          </Button>
        </div>
      )}
      {ed.links.map((link) => {
        const url = window.location.origin + '/recap/' + link.token
        return (
          <div key={link.token} className="flex flex-wrap items-center gap-3 border-t border-gold/30 pt-3">
            <a href={url} target="_blank" rel="noreferrer" className="text-sm text-gold underline">
              {t('Lire jusqu’au {date}', { date: t.date(link.expires) })} ↗
            </a>
            <CopyText value={url} />
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run('revoke', { edition: ed.id, token: link.token })}
            >
              {t('Révoquer le lien')}
            </Button>
          </div>
        )
      })}
    </Section>
  )
}

type Tab = 'write' | 'share' | 'sheets'
function Form({ review, run, busy }: { review: Review; run: Write<Review>; busy: boolean }) {
  const t = useT()
  const [tab, set] = useState<Tab>('write')
  const [draft, edit] = useState<{ version: number; private: string; group: string }>()
  const [preview, ask] = useState<number>()
  const local = draft ?? review
  const checkpoint = review.checkpoint
  const dirty = local.private !== review.private || local.group !== review.group
  const conflict = dirty && local.version !== review.version
  const blocker = useBlocker(dirty)
  useBeforeUnload((e) => {
    if (dirty) e.preventDefault()
  })
  function type(key: 'private' | 'group', text: string) {
    edit({ version: local.version, private: local.private, group: local.group, [key]: text })
    ask(undefined)
  }
  async function save() {
    const updated = await run('save', { version: local.version, private: local.private, group: local.group })
    if (updated) edit(undefined)
  }
  return (
    <div className="space-y-7">
      <header className="space-y-3">
        <Link to="/campaigns" className="eyebrow text-gold">
          ← {t('Campagnes et séances')}
        </Link>
        <h1 className="font-heading text-4xl sm:text-5xl">{review.title}</h1>
        <p className="font-serif text-xl">
          {t.date(review.date)} · {Math.round(checkpoint.elapsed / 60)} min ·{' '}
          {review.phase === 'finished' ? t('Enquête terminée') : t('Séance terminée')}
        </p>
      </header>
      {blocker.state === 'blocked' && (
        <div role="alert" className="space-y-2 border border-gold/40 p-4">
          <p>{t('Modifications non enregistrées')}</p>
          <Button variant="outline" onClick={() => blocker.reset()}>
            {t('Rester')}
          </Button>
          <Button variant="ghost" onClick={() => blocker.proceed()}>
            {t('Quitter sans enregistrer')}
          </Button>
        </div>
      )}
      <Tabs<Tab>
        choices={[
          ['write', t('Résumés')],
          ['share', t('Partager')],
          ['sheets', t('Progression')],
        ]}
        value={tab}
        set={set}
      />
      {tab === 'write' && (
        <>
          <div className="grid items-start gap-6 md:grid-cols-2">
            <Section title={t('Réservé au gardien')}>
              <details>
                <summary className="cursor-pointer text-gold">{t('Ce qui reste à résoudre')}</summary>
                {[
                  [t('Jets'), checkpoint.requests],
                  [t('Indices'), checkpoint.leads],
                  [t('Scènes'), checkpoint.unfinished],
                ].map(
                  ([label, rows]) =>
                    Array.isArray(rows) &&
                    rows.length > 0 && (
                      <div key={String(label)} className="mt-3">
                        <strong>{String(label)}</strong>
                        <ul className="list-disc pl-5 text-sm">
                          {rows.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    ),
                )}
              </details>
              <Textarea
                disabled={busy}
                className="min-h-72 font-serif text-lg"
                aria-label={t('Résumé privé')}
                maxLength={60000}
                value={local.private}
                onChange={(e) => type('private', e.target.value)}
              />
            </Section>
            <Section title={t('Toute la table')}>
              <p className="text-sm">
                {t('Vérifie les informations que les joueurs peuvent conserver. Ton résumé privé reste séparé.')}
              </p>
              <Textarea
                disabled={busy}
                className="min-h-72 font-serif text-lg"
                aria-label={t('Résumé du groupe')}
                maxLength={20000}
                value={local.group}
                onChange={(e) => type('group', e.target.value)}
              />
            </Section>
          </div>
          {conflict && (
            <Section title={t('Le résumé a changé ailleurs')}>
              <p className="whitespace-pre-wrap">{review.private}</p>
              <Recipient body={review.group} />
              <Button variant="outline" onClick={() => edit(undefined)}>
                {t('Charger la version distante')}
              </Button>
              <Button
                variant="ghost"
                onClick={() => edit({ version: review.version, private: local.private, group: local.group })}
              >
                {t('Revoir mes modifications')}
              </Button>
            </Section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || !dirty || conflict} onClick={save}>
              {t('Enregistrer les résumés')}
            </Button>
            {!dirty && (
              <p role="status" className="text-sm">
                {t('Brouillon enregistré')}
              </p>
            )}
            <Button
              disabled={busy || dirty || !review.group.trim()}
              variant="outline"
              onClick={() => ask(review.version)}
            >
              {t('Aperçu pour les joueurs')}
            </Button>
          </div>
          {preview === review.version && !dirty && (
            <>
              <Recipient body={review.group} />
              <p>{t('L’approbation fige cette version. Tu choisiras ensuite où la partager.')}</p>
              <Button
                disabled={busy}
                onClick={async () => {
                  if (await run('approve', { version: review.version, preview: review.group, confirm: true })) {
                    ask(undefined)
                    set('share')
                  }
                }}
              >
                {t('Approuver cette version')}
              </Button>
            </>
          )}
        </>
      )}
      {tab === 'share' && (
        <>
          <Approved item={review} busy={busy} run={run} />
          {discordEnabled && <Discord game={review.game} />}
        </>
      )}
      {tab === 'sheets' && <Progress review={review} />}
      <nav className="flex flex-wrap gap-5 border-t border-gold/30 pt-4 text-gold underline">
        {review.phase === 'ended' && <Link to={'/games/' + review.game}>{t('Reprendre la partie')}</Link>}
        <Link to="/campaigns">{t('Préparer la suite')}</Link>
        <Link to="/first-game">{t('Nouvelle partie')}</Link>
      </nav>
    </div>
  )
}

export function ReviewPage() {
  const { id = '' } = useParams()
  const t = useT()
  const { value, pending, error, busy, refresh, run } = useReview(id)
  return (
    <main className="mx-auto max-w-4xl space-y-6 wrap-anywhere">
      {error && (
        <div role="alert">
          <p>
            {error === 'draft_changed' ? t('Le résumé a changé ailleurs') : t('Impossible de charger le dossier.')}
          </p>
          <Button variant="outline" onClick={refresh}>
            {t('Actualiser')}
          </Button>
        </div>
      )}
      {pending && <p>{t('Ouverture de la séance…')}</p>}
      {value && <Form key={id} review={value} run={run} busy={busy} />}
    </main>
  )
}
