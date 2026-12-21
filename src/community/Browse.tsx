import { labels } from './words'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient, useMutation } from '@tanstack/react-query'
import { useChronicle } from '@/campaigns/api'
import { Button, buttonVariants } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { useMarketplaceStories, storyKeys } from '@/stories/api'
import { langCode, languageName } from '@/stories/languages'
import { writingKey } from '@/writing/api'
import { Text, Choice } from '@/writing/Fields'
import { community, type Shelf } from './api'
import { communityEntry, discover, editorial, emptySearch, type Publication, type Search } from './discovery'
import { Reason } from './Labels'

function ReaderComment({ item, shelf, id }: { item: Publication['reviews'][number]; shelf: Shelf; id: string }) {
  const t = useT()
  const spoiler = useMutation({ mutationFn: () => community<{ body: string }>('spoiler', { review: item.id }) })
  return (
    <div className="space-y-2 border-l border-gold/25 pl-4">
      {item.spoiler && (
        <Button
          variant="outline"
          size="sm"
          disabled={spoiler.isPending}
          onClick={() => (spoiler.data ? spoiler.reset() : spoiler.mutate())}
        >
          {spoiler.data ? t('Masquer les révélations') : t('Lire avec révélations')}
        </Button>
      )}
      {spoiler.error && <p role="alert">{t('Cet avis n’est plus disponible.')}</p>}
      {(item.body || spoiler.data) && (
        <>
          <p className="whitespace-pre-wrap">{item.body || spoiler.data?.body}</p>
          <Reason shelf={shelf} id={id} review={item.id} actions={['report']} />
        </>
      )}
    </div>
  )
}

function Published({ item, shelf }: { item: Publication; shelf: Shelf }) {
  const t = useT()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const copy = async () => {
    const result = await shelf.run('copy', { id: item.id })
    if (!result?.target) return
    await Promise.all([storyKeys.all, writingKey].map((queryKey) => qc.invalidateQueries({ queryKey })))
    void navigate('/stories/' + result.target)
  }
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {item.credit} · {item.license}
      </p>
      <Button disabled={shelf.busy} onClick={copy}>
        {t('Créer ma copie privée')}
      </Button>
      {!!item.reviews.length && (
        <details className="space-y-4">
          <summary className="cursor-pointer">
            {t('Avis de joueurs vérifiés')} · {item.reviews.length}
          </summary>
          {item.reviews.map((r) => (
            <ReaderComment key={r.id} item={r} id={item.id} shelf={shelf} />
          ))}
        </details>
      )}
      <Reason shelf={shelf} id={item.id} actions={['report', 'rights']} />
    </div>
  )
}

export function Discovery({ shelf }: { shelf: Shelf }) {
  const t = useT()
  const curated = useMarketplaceStories()
  const history = useChronicle()
  const [filters, set] = useState(emptySearch)
  const { tones, levels } = labels(t)
  const played = new Set(history.value?.games.filter((g) => g.played).map((g) => g.story))
  const entries = [
    ...(curated.data ?? []).flatMap((row) =>
      editorial(
        row.id,
        row.content,
        played.has(row.id),
        t('Lecture à voix haute, texte imprimable, son facultatif'),
      ),
    ),
    ...(shelf.value?.publications ?? []).map(communityEntry),
  ]
  const results = discover(entries, filters, t.lang)
  const eras = [...new Set(entries.flatMap(({ meta }) => (meta.era ? [meta.era] : [])))].sort()
  const languages = [...new Set(entries.map(({ meta }) => langCode(meta.lang)).filter(Boolean))]
  const field = (key: keyof Search) => ({
    value: filters[key],
    set: (value: string) => set({ ...filters, [key]: value }),
  })
  const range = (start: number, n: number, suffix = '') =>
    Array.from({ length: n }, (_, i): [string, string] => [String(start + i), String(start + i) + suffix])
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-2">
        <div className="col-span-full flex items-center justify-between">
          <h2 className="font-heading text-2xl">{t('Pour ta table')}</h2>
          <Button size="sm" variant="ghost" onClick={() => set(emptySearch)}>
            {t('Effacer')}
          </Button>
        </div>
        <Choice label={t('Joueurs')} optional {...field('players')} options={range(1, 12)} />
        <Choice
          label={t('Durée max.')}
          optional
          {...field('hours')}
          options={[...range(1, 8, ' h'), ['many', t('Plusieurs séances')]]}
        />
        <Choice
          label={t('Langue')}
          optional
          {...field('lang')}
          options={languages.map((c) => [c, languageName(c, t.lang)])}
        />
        <Choice label={t('Époque')} optional {...field('era')} options={eras.map((e) => [e, e])} />
        <Choice label={t('Ambiance')} optional {...field('tone')} options={Object.entries(tones)} />
        <Choice label={t('Expérience')} optional {...field('level')} options={Object.entries(levels)} />
        <div className="col-span-full space-y-3">
          <Choice
            label={t('Historique de jeu')}
            optional
            {...field('played')}
            options={[
              ['new', t('Jamais joué')],
              ['played', t('Déjà joué')],
            ]}
          />
          <Text label={t('Accessibilité recherchée')} hint={t('Ex. texte, son facultatif')} {...field('access')} />
          <Text label={t('Thèmes à éviter')} hint={t('Ex. mer, noyade')} {...field('avoid')} />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'Sépare les mots par des virgules. La recherche porte sur les mots exacts de la fiche. Vérifie les avertissements avec ton groupe.',
            )}
          </p>
        </div>
      </div>
      <div className="min-w-0 space-y-6">
        {(curated.error || history.error) && (
          <p role="alert">{t('La bibliothèque ou l’historique est incomplet.')}</p>
        )}
        <p className="eyebrow" role="status">
          {t('Enquêtes disponibles')} · {results.length}
        </p>
        {!!filters.played && !history.value ? (
          <p>{t('Historique en attente')}</p>
        ) : !results.length && !curated.isPending && !shelf.pending ? (
          <p>{t('Aucune enquête ne correspond encore. Essaie moins de filtres.')}</p>
        ) : (
          results.map(({ id, meta, level, tones: styles, played, access, publication }, i) => (
            <article className="space-y-4 border-t border-gold/35 pt-6 wrap-anywhere" key={id}>
              <div className="flex items-start gap-4">
                <span className="font-heading text-4xl text-gold/65" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="space-y-1">
                  <p className="eyebrow">
                    {publication ? t('Communauté') : t('Sélection Grimoire')} {played && ' · ' + t('Déjà joué')}
                  </p>
                  <h2 className="font-heading text-3xl">{meta.title}</h2>
                </div>
              </div>
              <p className="font-serif text-xl leading-relaxed">{meta.summary}</p>
              <p className="text-sm leading-6 text-gold">
                {[
                  languageName(langCode(meta.lang), t.lang),
                  meta.era,
                  meta.players?.min && meta.players.max
                    ? t('{min} à {max} joueurs', { min: meta.players.min, max: meta.players.max })
                    : null,
                  meta.duration,
                  level && levels[level],
                  ...styles.map((k) => tones[k]),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-sm">{access}</p>
              <p className="text-sm text-muted-foreground">
                {t('Thèmes sensibles')} · {meta.contentWarnings?.join(' · ') || t('Non renseignés')}
              </p>
              {publication ? (
                <Published item={publication} shelf={shelf} />
              ) : (
                <Link className={buttonVariants()} to={'/first-game?story=' + id}>
                  {t('Préparer cette histoire')}
                </Link>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  )
}
