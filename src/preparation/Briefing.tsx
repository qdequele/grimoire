import { BookOpen, Clock3, Mic, NotebookPen } from 'lucide-react'
import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import { KeeperReader } from '@/tools/scenarios/ScenarioPage'
import { anchor, namesOf, StoryNames, StoryText } from '@/tools/scenarios/StoryText'
import { sceneRoutes } from '@/sessions/leads'
import type { Draft } from './model'
import type { KeeperStory } from './story'
import type { Edit } from './useDraftEditor'

function Bullets({ items, title }: { items?: string[]; title: string }) {
  if (!items?.length) return null
  return (
    <section className="space-y-3">
      <h3 className="eyebrow">{title}</h3>
      <ul className="list-disc space-y-3 pl-5 font-serif text-xl leading-relaxed marker:text-gold">
        {items.map((item, i) => <li key={i}><StoryText text={item} /></li>)}
      </ul>
    </section>
  )
}

export function Notes({ label, noteKey, draft, edit }: { label: string; noteKey: string; draft: Draft; edit: Edit }) {
  const t = useT()
  return (
    <label className="flex flex-col gap-2 print:hidden">
      <span className="flex items-center gap-2 text-sm text-gold"><NotebookPen className="size-4" /> {label}</span>
      <Textarea maxLength={3000} placeholder={t('Une intention, un indice à déplacer, une voix à essayer…')}
        value={draft.notes[noteKey] ?? ''} onChange={(event) => {
          const notes = { ...draft.notes }
          if (event.target.value) notes[noteKey] = event.target.value
          else delete notes[noteKey]
          edit({ notes })
        }} />
    </label>
  )
}

type Depth = 'short' | 'long' | 'all'

/** Keeper-only guidance. The public story reader never receives this panel. */
function CluePaths({ story, short }: { story: KeeperStory; short: boolean }) {
  const t = useT()
  const graph = story.investigation
  if (!graph?.conclusions.length && !graph?.clues.length) return null
  const routes = sceneRoutes(story)
  const conclusions = new Map(graph.conclusions.map((c) => [c.id, c.title]))
  const scenes = new Map(story.acts.flatMap((act) => act.scenes.map((s) => [s.id, s.title] as const)))
  const backup = graph.clues.find((c) => !c.decoy && c.backup && routes.has(c.scene) && !c.requires.length)
  return (
    <section className="space-y-3">
      <h3 className="eyebrow">{t('Le chemin des indices')}</h3>
      <ul className="space-y-1 font-heading text-xl">
        {graph.conclusions.map((c) => (
          <li key={c.id}>{c.title}</li>
        ))}
      </ul>
      {short && backup?.backup && (
        <p className="font-serif text-lg text-gold">
          {t('Piste de secours')} · <StoryText text={backup.backup} />
        </p>
      )}
      {!short &&
        graph.clues.map((c) => (
          <article className="space-y-1 border-l border-gold/40 pl-4 font-serif text-lg" key={c.id}>
            <p className="eyebrow">
              {scenes.get(c.scene) ?? c.scene}
              {!routes.has(c.scene) && <> · {t('Hors parcours · à improviser')}</>}
              {c.decoy && <> · {t('Fausse piste')}</>}
            </p>
            <strong>
              <StoryText text={c.text} />
            </strong>{' '}
            → {conclusions.get(c.conclusion) ?? c.conclusion}
            {!!c.requires.length && (
              <p>
                {t('Prérequis')} · {c.requires.map((id) => conclusions.get(id) ?? id).join(' · ')}
              </p>
            )}
            {c.source && (
              <p>
                {t('Source principale')} · <StoryText text={c.source} />
              </p>
            )}
            {c.backup && (
              <p className="text-gold">
                {t('Piste de secours')} · <StoryText text={c.backup} />
              </p>
            )}
          </article>
        ))}
    </section>
  )
}

export function Briefing({ story, draft, edit }: { story: KeeperStory; draft: Draft; edit: Edit }) {
  const t = useT()
  const [depth, setDepth] = useState<Depth>('short')
  const opening = story.acts[0].scenes[0]
  const overview = story.overview
  const names = namesOf(story)
  const follow = (target: string) => {
    setDepth('all')
    requestAnimationFrame(() => {
      const element = document.getElementById(target)
      if (!element) return
      element.tabIndex = -1
      element.focus({ preventScroll: true })
      element.scrollIntoView({ block: 'start' })
    })
  }
  const orphaned = Object.keys(draft.notes).filter((key) => key.startsWith('scene:') && !names.scene.has(key.slice(6)))
  const options = [
    ['short', t('5 min · L’essentiel')],
    ['long', t('20 min · L’enquête')],
    ['all', t('Texte intégral')],
  ] as const
  return (
    <article className="flex min-w-0 flex-col gap-7 wrap-anywhere">
      <div className="flex flex-wrap gap-x-4 border-b border-gold/30 print:hidden" role="group" aria-label={t('Temps de préparation')}>
        {options.map(([id, label]) => {
          const Icon = id === 'all' ? BookOpen : Clock3
          return (
            <button type="button" key={id} aria-pressed={depth === id}
              className={cn('flex min-h-11 items-center gap-1.5 border-b-2 border-transparent py-2 text-sm text-muted-foreground hover:text-gold',
                depth === id && 'border-gold text-gold')}
              onClick={() => setDepth(id)}>
              <Icon className="size-4" /> {label}
            </button>
          )
        })}
      </div>
      {orphaned.map((key) => (
        <Notes
          key={key}
          label={t('Scène absente du scénario · {id}', { id: key.slice(6) })}
          noteKey={key}
          draft={draft}
          edit={edit}
        />
      ))}
      <StoryNames value={{ ...names, follow }}>
        <CluePaths story={story} short={depth === 'short'} />
      </StoryNames>
      {depth === 'all' ? (
        <KeeperReader story={story} annotation={(scene) => (
          <Notes label={t('Note privée · {title}', { title: scene.title })} noteKey={`scene:${scene.id}`} draft={draft} edit={edit} />
        )} />
      ) : (
        <StoryNames value={{ ...names, follow }}>
          <section className="space-y-3">
            <h2 className="font-heading text-3xl">{t('Le secret')}</h2>
            {depth === 'short' && story.brief ? (
              <>
                <p className="font-serif text-xl leading-relaxed">{story.brief.truth}</p>
                <p className="border-l-2 border-gold pl-4 font-serif text-xl leading-snug">{story.brief.stakes}</p>
                {overview?.secret && (
                  <details>
                    <summary className="w-fit cursor-pointer text-sm text-gold">{t('Lire tout le secret')}</summary>
                    <p className="mt-3 font-serif text-xl leading-relaxed"><StoryText text={overview.secret} /></p>
                  </details>
                )}
              </>
            ) : (
              <p className="font-serif text-xl leading-relaxed">
                <StoryText text={overview?.secret || t('Que s’est-il vraiment passé ? Note la cause du mystère et ce qui arrivera si personne n’intervient.')} />
              </p>
            )}
          </section>
          <section className="space-y-3 border-y border-gold/50 bg-gold/5 p-5">
            <h3 className="eyebrow flex items-center gap-2"><Mic className="size-4" />
              {opening.readAloud.length ? t('À lire aux joueurs') : t('Préparer l’ouverture')}
            </h3>
            {opening.readAloud.length ? opening.readAloud.map((text, i) => (
              <p key={i} className="font-serif text-xl leading-relaxed italic"><StoryText text={text} /></p>
            )) : <p>{t('Décris un détail inhabituel, puis demande à chaque joueur ce que fait son investigateur.')}</p>}
            <button type="button" className="text-sm text-gold underline underline-offset-4" onClick={() => follow(anchor('scene', opening.id))}>
              {t('Voir la scène · {title}', { title: opening.title })}
            </button>
          </section>
          <Bullets title={t('À ne pas manquer')} items={overview?.mustNotMiss.length ? overview.mustNotMiss
            : [t('Relève un indice indispensable dans chaque scène. Si un jet échoue, où le groupe pourrait-il le retrouver ?')]} />
          <Bullets title={t('Si les joueurs bloquent')} items={overview?.ifStuck.length ? overview.ifStuck
            : [t('Rappelle deux faits établis et demande quel lien les unit. Fais revenir un témoin avec une nouvelle piste.')]} />
          {depth === 'long' && (
            <>
              <Bullets title={t('Les grandes étapes')} items={overview?.steps.length ? overview.steps
                : story.acts.flatMap((act) => act.scenes.map((scene) => `[[${scene.id}]] ${scene.lead ?? ''}`))} />
              <Bullets title={t('Les embranchements')} items={overview?.branches} />
              {story.knowledge.length > 0 && (
                <section className="space-y-3">
                  <h3 className="eyebrow">{t('Qui sait quoi')}</h3>
                  {story.knowledge.map((item, i) => (
                    <div className="border-l border-gold/50 pl-3 font-serif text-lg" key={i}>
                      <strong><StoryText text={item.need} /></strong>
                      {item.best && <p><StoryText text={item.best} /></p>}
                      {item.backup && <p className="text-gold">{t('Sinon')} · <StoryText text={item.backup} /></p>}
                    </div>
                  ))}
                </section>
              )}
              <Bullets title={t('Personnages')} items={story.npcs.map((npc) => `{{npc:${npc.id}}} ${npc.role ?? npc.personality ?? ''}`)} />
              <Bullets title={t('Documents à remettre aux joueurs')} items={story.handouts.map((h) => `{{handout:${h.id}}}`)} />
              <Bullets title={t('Conseils au gardien')} items={overview?.keeperTips} />
            </>
          )}
        </StoryNames>
      )}
    </article>
  )
}
