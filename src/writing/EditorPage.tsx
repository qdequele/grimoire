import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { Download, Redo2, Undo2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/auth'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useT } from '@/i18n/t'
import { readStory } from '@/preparation/story'
import { Section } from '@/sessions/Common'
import { KeeperReader } from '@/tools/scenarios/ScenarioPage'
import { Upload } from './Media'
import { asPack, exportManuscript, validateBook, workshop, type Manuscript } from './api'
import { inspect, type Area } from './graph'
import { useManuscript } from './useManuscript'
import { Scenes } from './Scenes'
import { Cast, Props, Roles } from './Resources'
import { Routes } from './Routes'
import { SavedDraft } from './excerpt'
import { AudiencePreview, EditionPreview } from './Preview'
import { Premise } from './Premise'

function Editor({ initial }: { initial: Manuscript }) {
  const t = useT()
  const reminders = useQuery({
    queryKey: ['writing-notes', initial.id],
    gcTime: 0,
    queryFn: async () => {
      const { data } = await supabase.rpc('writing_reminders', { p_id: initial.id }).throwOnError()
      return data as unknown as Array<{ title: string; notes: string }>
    },
  })
  const writer = useManuscript(initial)
  const { body: book, change, saved, blocker } = writer
  const [tab, set] = useState<Area>('premise')
  const [confirm, ask] = useState<string>()
  const [exportError, fail] = useState(false)
  const [showChecks, expand] = useState(false)
  const issues = useMemo(() => inspect(book, saved.pack_files, t), [book, saved.pack_files, t])
  const parsed = useMemo(() => validateBook(book), [book])
  const problem = issues.some((i) => i.blocking) || parsed.errors.length > 0
  const reader = useMemo(() => readStory(book), [book])
  const latest = saved.editions[0]
  const disabled = writer.busy || writer.dirty || writer.writing || !!writer.remote
  const fields = { book, change, files: saved.pack_files, pack: asPack(saved) }
  const menus: Record<Area, string> = {
    premise: t('Point de départ'),
    scenes: t('Scènes'),
    cast: t('Témoins et lieux'),
    routes: t('Le chemin des indices'),
    roles: t('Motivations personnelles'),
    props: t('Documents'),
    preview: t('Lire et répéter'),
    editions: t('Versions et export'),
  }
  function visit(key: Area, target?: string) {
    set(key)
    requestAnimationFrame(() => {
      const node = document.getElementById(target || 'writing')
      if (node) {
        node.focus({ preventScroll: true })
        node.scrollIntoView({ block: 'start' })
      }
    })
  }
  async function download() {
    fail(false)
    try {
      await exportManuscript(saved, book)
    } catch {
      fail(true)
    }
  }
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link to="/write" className="eyebrow text-gold">
          ← {t('Atelier d’écriture')}
        </Link>
        <h1 className="font-heading text-4xl wrap-anywhere sm:text-5xl">
          {book.meta.title || t('Nouvelle enquête')}
        </h1>
      </header>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-y border-gold/40 bg-background py-2 print:hidden">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('Annuler')}
            disabled={!writer.undo || writer.busy}
            onClick={writer.undo}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('Rétablir')}
            disabled={!writer.redo || writer.busy}
            onClick={writer.redo}
          >
            <Redo2 />
          </Button>
          <span className="text-xs text-muted-foreground" role="status">
            {writer.problem || writer.remote
              ? t('Modifications non enregistrées')
              : disabled
                ? t('Enregistrement…')
                : t('Brouillon enregistré')}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" aria-expanded={showChecks} onClick={() => expand(!showChecks)}>
            {t('Vérifications')} · {issues.length + parsed.errors.length + parsed.warnings.length}
          </Button>
          <Button onClick={() => visit('editions')}>{t('Préparer une version')}</Button>
        </div>
      </div>
      {reminders.data?.map((row, i) => (
        <details key={i} className="border-l border-gold/40 pl-4">
          <summary className="cursor-pointer text-gold">
            {t('Mes notes privées')} · {row.title}
          </summary>
          <p className="whitespace-pre-wrap">{row.notes}</p>
        </details>
      ))}
      {showChecks && (
        <Section title={t('Vérifications')}>
          {issues.map((i, n) => (
            <button
              type="button"
              key={n}
              className="block cursor-pointer text-left underline hover:text-gold"
              onClick={() => visit(i.area, i.target)}
            >
              {i.blocking ? t('À corriger') : t('Conseil')} · {i.text}
            </button>
          ))}
          {[...parsed.errors, ...parsed.warnings].map((e, i) => (
            <p key={i}>{t(e)}</p>
          ))}
          {!problem && !issues.length && !parsed.warnings.length && <p>{t('Aucun problème détecté.')}</p>}
        </Section>
      )}
      {writer.problem && (
        <div role="alert" className="space-y-2">
          <p>
            {writer.problem === 'image'
              ? t('Image non enregistrée. Vérifie le format et la taille, puis sélectionne-la à nouveau.')
              : writer.problem === 'source_changed'
                ? t(
                    'L’histoire a été modifiée ailleurs. Exporte ce brouillon avant de le rapprocher de la nouvelle histoire.',
                  )
                : t('Enregistrement interrompu. Le brouillon reste disponible ici.')}
          </p>
          <Button variant="outline" onClick={writer.retry}>
            {writer.problem === 'image' ? t('Fermer') : t('Réessayer')}
          </Button>
        </div>
      )}
      {writer.dirty && (writer.problem || writer.remote) && (
        <div className="space-y-2">
          {writer.backup === 'stored' ? (
            <p role="status">{t('Copie gardée dans cet onglet pour huit heures au maximum.')}</p>
          ) : (
            <>
              <p className="text-sm">
                {t(
                  'Sur un appareil personnel, tu peux conserver le texte dans cet onglet en cas de rechargement. La déconnexion efface la copie.',
                )}
              </p>
              <Button variant="outline" onClick={writer.keep}>
                {t('Conserver dans cet onglet')}
              </Button>
              {writer.backup === 'unavailable' && (
                <p role="alert">{t('Stockage indisponible. Garde cette page ouverte.')}</p>
              )}
            </>
          )}
        </div>
      )}
      {writer.remote && (
        <Section
          title={
            writer.recovered
              ? t('Copie récupérée dans cet onglet')
              : t('Un autre appareil a enregistré des changements')
          }
        >
          <p>{t('Compare les versions et conserve une copie avant de choisir.')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {[book, writer.remote.body].map((v, i) => (
              <div className="min-w-0" key={i}>
                <p className="eyebrow">{i ? t('En ligne') : t('Sur cet appareil')}</p>
                <pre className="max-h-52 overflow-auto whitespace-pre-wrap">{JSON.stringify(v, null, 2)}</pre>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={download}>
              {t('Exporter ma copie')}
            </Button>
            <Button onClick={writer.reload}>{t('Charger la version distante')}</Button>
            <Button variant="destructive" onClick={writer.resolve}>
              {t('Remplacer par ma version')}
            </Button>
          </div>
        </Section>
      )}
      {exportError && <p role="alert">{t('Export impossible. Vérifie les fichiers du pack.')}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
        <nav
          className="flex flex-wrap gap-1 print:hidden lg:sticky lg:top-20 lg:flex-col"
          aria-label={t('Atelier d’écriture')}
        >
          {(Object.keys(menus) as Area[]).map((key, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-left text-sm hover:text-gold aria-pressed:bg-gold/10 aria-pressed:text-gold"
              onClick={() => visit(key)}
            >
              <span className="font-mono text-xs opacity-70">0{i + 1}</span>
              {menus[key]}
            </button>
          ))}
        </nav>
        <SavedDraft value={disabled ? null : saved}>
          <fieldset
            disabled={writer.busy}
            id="writing"
            className="min-w-0 scroll-mt-32 space-y-5 wrap-anywhere"
            tabIndex={-1}
          >
            <h2 className="font-heading text-3xl">{menus[tab]}</h2>
            {(tab === 'props' || tab === 'cast') && (
              <Upload disabled={disabled} send={(file) => void writer.commit(undefined, file)} />
            )}
            {tab === 'premise' && <Premise {...fields} />}
            {tab === 'scenes' && <Scenes {...fields} />}
            {tab === 'cast' && <Cast {...fields} />}
            {tab === 'routes' && <Routes {...fields} />}
            {tab === 'roles' && <Roles {...fields} />}
            {tab === 'props' && <Props {...fields} />}
            {tab === 'preview' && reader && (
              <>
                <Button variant="outline" onClick={() => visit('routes')}>
                  {t('Essayer un parcours')}
                </Button>
                {!disabled && <AudiencePreview draft={saved} />}
                <KeeperReader story={reader} />
              </>
            )}
            {tab === 'editions' && (
              <>
                <p className="font-serif text-xl">
                  {t(
                    'Une version est une copie privée prête à jouer. Les parties en cours conservent leur ancienne version.',
                  )}
                </p>
                {problem && (
                  <button
                    className="cursor-pointer text-gold underline"
                    type="button"
                    onClick={() => expand(true)}
                  >
                    {t('Corrige les erreurs avant de jouer.')}
                  </button>
                )}
                <div className="flex flex-wrap gap-3">
                  <Button disabled={disabled || problem} onClick={() => ask('publish')}>
                    {t('Créer une version jouable')}
                  </Button>
                  <Button variant="outline" disabled={problem} onClick={download}>
                    <Download />
                    {t('Exporter le pack')}
                  </Button>
                </div>
                {saved.story_id && (
                  <Link className="inline-block text-gold underline" to={`/first-game?story=${saved.story_id}`}>
                    {t('Préparer cette histoire')} {latest && `· v${latest.num}`} →
                  </Link>
                )}
                {saved.editions.map((ed) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/25 pt-4"
                    key={ed.id}
                  >
                    <p>
                      v{ed.num} · {ed.title} · {t.date(ed.created)}
                    </p>
                    {saved.origin === 'original' && (
                      <Link className="text-sm text-gold underline" to={'/community?edition=' + ed.id}>
                        {t('Mes soumissions')}
                      </Link>
                    )}
                    <EditionPreview id={saved.id} edition={ed} />
                    <Button disabled={disabled} variant="outline" onClick={() => ask(ed.id)}>
                      {t('Restaurer dans le brouillon')}
                    </Button>
                  </div>
                ))}
              </>
            )}
          </fieldset>
        </SavedDraft>
      </div>
      <Dialog
        open={!!confirm}
        onOpenChange={(value) => {
          if (!value) ask(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>
            {confirm === 'publish' ? t('Créer une version jouable') : t('Restaurer dans le brouillon')}
          </DialogTitle>
          <DialogDescription>
            {confirm === 'publish'
              ? t('Cette version remplacera la copie jouable dans tes histoires privées.')
              : t('Le brouillon actuel sera remplacé. Les versions jouables seront conservées.')}
          </DialogDescription>
          <Button
            disabled={disabled}
            onClick={() => {
              void writer.commit(confirm === 'publish' ? undefined : confirm)
              ask(undefined)
            }}
          >
            {t('Confirmer')}
          </Button>
          <Button variant="outline" onClick={() => ask(undefined)}>
            {t('Annuler')}
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={blocker.state === 'blocked' && !!(writer.problem || writer.remote)}
        onOpenChange={(v) => {
          if (!v) blocker.reset?.()
        }}
      >
        <DialogContent>
          <DialogTitle>{t('Modifications non enregistrées')}</DialogTitle>
          <DialogDescription>
            {t('Si tu quittes le dossier, tu perdras tes dernières modifications.')}
          </DialogDescription>
          <Button onClick={() => blocker.reset?.()}>{t('Rester')}</Button>
          <Button variant="outline" onClick={() => blocker.proceed?.()}>
            {t('Quitter sans enregistrer')}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function EditorPage() {
  const { id } = useParams()
  const { session } = useAuth()
  const t = useT()
  const draft = useQuery({
    queryKey: ['manuscript', session?.user.id, id],
    queryFn: () => workshop('get', { id }),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  })
  if (draft.data) return <Editor key={draft.data.id} initial={draft.data} />
  return draft.isPending ? (
    <p>{t('Enregistrement…')}</p>
  ) : (
    <p role="alert">{t('Impossible de charger le dossier.')}</p>
  )
}
