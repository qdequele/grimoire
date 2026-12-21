import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useT, type T } from '@/i18n/t'
import { gameKeys, useGame, type GameRow } from '@/games/api'
import { Section } from '@/sessions/Common'
import { readStory } from '@/preparation/story'
import { printText } from '@/writing/print'
import { localEvents } from './compare'
import {
  compareEdition,
  fieldwork,
  prepareKit,
  vault,
  type Entry,
  type Opened,
  type Stamp,
  type Summary,
} from './kit'

function timeline(entries: Entry[], t: T) {
  return entries
    .map(
      (e) =>
        new Date(e.at).toLocaleString(t.lang) +
        ' · ' +
        { scene: t('Scène'), note: t('Note'), roll: t('Jet') }[e.kind] +
        ' · ' +
        e.body,
    )
    .join('\n')
}

function Adoption({ game }: { game: GameRow }) {
  const t = useT()
  const check = useQuery({
    queryKey: ['edition-check', game.id],
    queryFn: () => compareEdition(game.id),
    retry: false,
    gcTime: 0,
  })
  const [values, set] = useState<Record<string, string>>({})
  const [reviewed, review] = useState<string>()
  const [issue, warn] = useState(false)
  const [busy, wait] = useState(false)
  const result = check.data
  if (!result?.available) return null
  const confirm = reviewed === result.version
  return (
    <Section title={t('Une autre version est disponible')}>
      <p>{result.title}</p>
      <p>
        {t(
          'Les parties déjà lancées gardent leur version. Ferme l’écran de jeu avant de changer celle-ci. Les copies hors ligne devront être recréées.',
        )}
      </p>
      {result.removed.map((id) => (
        <label key={id} className="block text-sm">
          {t('Remplacer la scène {id} par', { id })}
          <NativeSelect
            className="w-full"
            value={values[id] ?? ''}
            onChange={(e) => {
              set({ ...values, [id]: e.target.value })
              review(undefined)
            }}
          >
            <option value="">—</option>
            {result.choices.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </NativeSelect>
        </label>
      ))}
      {issue && <p role="alert">{t('La partie a changé. Vérifie la comparaison.')}</p>}
      <Button
        disabled={busy || result.removed.some((id) => !result.choices.includes(values[id]))}
        variant="outline"
        onClick={async () => {
          if (!confirm) {
            review(result.version)
            return
          }
          wait(true)
          try {
            await compareEdition(game.id, result.version, values)
            window.location.reload()
          } catch {
            warn(true)
            set({})
            review(undefined)
            void check.refetch()
          } finally {
            wait(false)
          }
        }}
      >
        {confirm ? t('Confirmer le changement de version') : t('Changer de version')}
      </Button>
    </Section>
  )
}

function FieldKit({ game, current, refresh }: { game: GameRow; current: Summary; refresh: () => void }) {
  const t = useT()
  const qc = useQueryClient()
  const id = game.id
  const owner = game.owner_id
  const [stamp, remember] = useState<Stamp | null>()
  const [secret, type] = useState('')
  const [opened, open] = useState<Opened>()
  const [chosen, select] = useState<string[]>([])
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [remove, ask] = useState(false)
  const [adopt, accept] = useState(false)
  const [reviewed, review] = useState<string>()
  const story = readStory(game.story?.content)
  const pictures = game.story?.pack_files.filter((f) => /^images\/[\w./-]+\.(png|jpe?g|webp)$/i.test(f)) ?? []
  const events = opened ? localEvents(opened.events, current.history) : []
  const scene = events.filter((e) => e.kind === 'scene').at(-1)?.body
  const changed = opened?.kit.version !== current.version
  const enabled = import.meta.env.VITE_OFFLINE_WRITES !== 'false'
  const url = '/field/index.html#' + id + '/' + t.lang
  const generic = t('Copie indisponible. Vérifie la phrase secrète, le réseau et les autorisations du navigateur.')
  useEffect(() => {
    let active = true
    void vault()
      .then(async (v) => {
        await v.expire(owner)
        const meta = await v.info(owner, id)
        if (active) remember(meta)
      })
      .catch(() => {
        if (active) warn(generic)
      })
    return () => {
      active = false
    }
  }, [owner, id, generic])
  async function run(action: 'save' | 'unlock' | 'remove' | 'sync') {
    if (busy) return
    wait(true)
    warn('')
    try {
      const v = await vault()
      if (action === 'save') {
        await v.save(owner, id, secret, await prepareKit(game, current, chosen))
      } else if (action === 'unlock') {
        open(await v.openKit(owner, id, secret))
        review(undefined)
        accept(false)
      } else if (action === 'remove' && stamp) {
        await v.remove(owner, id, stamp)
        ask(false)
        open(undefined)
      } else if (action === 'sync' && opened && reviewed === current.version) {
        const result = await fieldwork(id, events, current.version, adopt)
        if (localEvents(events, result.history).length) throw new Error('incomplete')
        await opened.replace([])
        open(undefined)
        refresh()
        void qc.invalidateQueries({ queryKey: gameKeys.all })
      }
      type('')
      remember(await v.info(owner, id))
    } catch (e) {
      if (action === 'save') {
        // A failed read-back can leave an encrypted record. Let the Keeper
        // explicitly remove it or retry unlocking without overwriting it.
        void vault()
          .then((v) => v.info(owner, id))
          .then(remember)
          .catch(() => {})
      }
      const code = (e as Error).message
      warn(
        code === 'space' || (e as Error).name === 'QuotaExceededError'
          ? t('Espace insuffisant. Désélectionne des images puis réessaie.')
          : code === 'asset'
            ? t('Une image est absente. La copie n’a pas été créée.')
            : code === 'game_changed'
              ? t('La partie a changé. Vérifie la comparaison.')
              : code === 'stale_copy'
                ? t('Le carnet a changé dans un autre onglet. Recharge cette page.')
                : generic,
      )
      review(undefined)
      refresh()
    } finally {
      wait(false)
    }
  }
  if (!story) return <p role="alert">{t('Impossible de charger le dossier.')}</p>
  const keeperText = [
    story.overview?.secret,
    ...(story.overview?.steps ?? []),
    ...(story.overview?.mustNotMiss ?? []),
    ...story.acts.flatMap((a) =>
      a.scenes.map((s) =>
        [
          s.title,
          s.lead,
          ...s.readAloud,
          ...s.flow.map((f) => [f.title, f.text, f.success, f.failure].filter(Boolean).join(' · ')),
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    ),
    ...story.knowledge.map((k) => [k.need, k.best, k.backup].filter(Boolean).join('\n')),
    ...(story.investigation?.clues ?? []).map((c) => [c.text, c.backup].filter(Boolean).join('\n')),
    ...current.party.map((p) =>
      [
        p.name,
        t('PV') + ' ' + p.points.pv,
        'SAN ' + p.points.san,
        t('PM') + ' ' + p.points.pm,
        t('Chance') + ' ' + p.points.chance,
        ...(Array.isArray(p.continuity) ? p.continuity.map((row) => row?.label) : []),
      ].join(' · '),
    ),
    current.memo,
    ...Object.values(current.notes),
    timeline(current.history, t),
  ]
    .filter(Boolean)
    .join('\n\n')
  const shareText = current.shared.map((d) => d.title + '\n' + d.body).join('\n\n')
  const print = (title: string, text: string) => {
    if (!printText(title, text)) warn(t('Autorise la fenêtre d’impression pour ce site.'))
  }
  return (
    <main className="mx-auto max-w-4xl space-y-8 wrap-anywhere">
      <header className="space-y-3">
        <Link to={'/games/' + id} className="eyebrow text-gold">
          ← {story.meta.title}
        </Link>
        <h1 className="font-heading text-4xl sm:text-5xl">{t('Télécharger pour ce soir')}</h1>
        <p className="font-serif text-xl">
          {t(
            'Garde le dossier du gardien, les notes et les fiches sur cet appareil. Hors ligne, tu peux changer de scène et noter les jets physiques. La table en direct reste en ligne.',
          )}
        </p>
      </header>
      {error && (
        <p role="alert" className="text-gold">
          {error}
        </p>
      )}
      <div className="grid items-start gap-8 md:grid-cols-[1.4fr_1fr]">
        <Section title={t('Réservé au gardien')}>
          <p>
            {t(
              'Utilise un appareil personnel. La copie chiffrée expire dans sept jours et sera effacée à la déconnexion, y compris les notes non importées.',
            )}
          </p>
          {stamp && (
            <>
              <p>{t('Dernière copie du {date}', { date: new Date(stamp.saved).toLocaleString(t.lang) })}</p>
              <a className="inline-block text-gold underline underline-offset-4" href={url}>
                {t('Ouvrir le carnet hors ligne')} →
              </a>
              <p className="text-sm text-muted-foreground">
                {t('Ajoute le carnet à tes favoris pour le retrouver sans réseau.')}
              </p>
            </>
          )}
          {stamp === null && !!pictures.length && (
            <fieldset className="space-y-2">
              <legend>{t('Images à emporter · 24 Mo au total')}</legend>
              {pictures.map((path) => (
                <label className="flex items-center gap-2 text-sm" key={path}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(path)}
                    onChange={(e) =>
                      select(e.target.checked ? [...chosen, path] : chosen.filter((x) => x !== path))
                    }
                  />
                  {path}
                </label>
              ))}
            </fieldset>
          )}
          {stamp !== undefined && (stamp || (current.pinned && enabled)) && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                void run(stamp ? 'unlock' : 'save')
              }}
            >
              <label className="block text-sm">
                {t('Phrase secrète de cette copie · 10 caractères minimum')}
                <Input
                  required
                  type="password"
                  autoComplete="off"
                  minLength={10}
                  value={secret}
                  onChange={(e) => type(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy || secret.length < 10}>
                <Download />
                {stamp ? t('Lire les notes de l’appareil') : t('Télécharger et vérifier')}
              </Button>
            </form>
          )}
          {!current.pinned && <p>{t('Choisis une version de l’histoire avant de télécharger la partie.')}</p>}
          {stamp && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} variant="outline" onClick={() => ask(!remove)}>
                {remove ? t('Annuler') : t('Effacer la copie locale')}
              </Button>
              {remove && (
                <Button disabled={busy} variant="destructive" onClick={() => run('remove')}>
                  {t('Effacer aussi les notes locales')}
                </Button>
              )}
            </div>
          )}
        </Section>
        <div className="space-y-6">
          <Section title={t('Deux dossiers à imprimer')}>
            <Button
              variant="outline"
              onClick={() => print(t('Réservé au gardien') + ' · ' + story.meta.title, keeperText)}
            >
              <Printer />
              {t('Dossier privé')}
            </Button>
            <p className="text-sm">
              {t('Le dossier des joueurs contient uniquement les textes remis à toute la table.')}
            </p>
            <Button variant="outline" disabled={!shareText} onClick={() => print(t('Toute la table'), shareText)}>
              <Printer />
              {t('Documents publics')}
            </Button>
          </Section>
          <Adoption game={game} />
        </div>
      </div>
      {opened && (
        <Section title={t('Comparer avant l’import')}>
          {!events.length ? (
            <p>{t('Aucune nouvelle note locale.')}</p>
          ) : (
            <>
              {changed && (
                <p role="alert" className="text-gold">
                  {t(
                    'La copie en ligne a changé depuis le téléchargement. Les notes seront ajoutées sans effacer le journal.',
                  )}
                </p>
              )}
              <div className="grid gap-4 whitespace-pre-wrap sm:grid-cols-2">
                <article>
                  <h3 className="eyebrow">
                    {t('En ligne')} · {current.scene}
                  </h3>
                  {timeline(current.history, t)}
                </article>
                <article>
                  <h3 className="eyebrow">
                    {t('Sur cet appareil')} · {scene ?? opened.kit.scene}
                  </h3>
                  {timeline(events, t)}
                </article>
              </div>
              <Button variant="outline" onClick={() => print(t('Journal hors ligne'), timeline(events, t))}>
                {t('Exporter les notes')}
              </Button>
              {scene && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={adopt}
                    onChange={(e) => {
                      accept(e.target.checked)
                      review(undefined)
                    }}
                  />
                  {t('Reprendre à la scène {scene}. Ferme d’abord les autres fenêtres du jeu.', { scene })}
                </label>
              )}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={reviewed === current.version}
                  onChange={(e) => review(e.target.checked ? current.version : undefined)}
                />
                {t('J’ai comparé les deux versions. Aucun point ne sera modifié.')}
              </label>
              <Button disabled={busy || reviewed !== current.version} onClick={() => run('sync')}>
                {t('Importer les notes')}
              </Button>
            </>
          )}
        </Section>
      )}
      {!!current.history.length && (
        <Section title={t('Notes importées')}>
          <p className="whitespace-pre-wrap">{timeline(current.history, t)}</p>
        </Section>
      )}
    </main>
  )
}

export function KitPage() {
  const t = useT()
  const { id = '' } = useParams()
  const game = useGame(id)
  const status = useQuery({
    queryKey: ['fieldwork', game.data?.owner_id, id],
    enabled: !!game.data,
    gcTime: 0,
    queryFn: () => fieldwork(id),
  })
  if (game.error || status.error) return <p role="alert">{t('Impossible de charger le dossier.')}</p>
  if (!game.data || !status.data) return <p>{t('Ouverture de la séance…')}</p>
  return (
    <FieldKit
      key={id}
      game={game.data}
      current={status.data}
      refresh={() => {
        void status.refetch()
      }}
    />
  )
}
