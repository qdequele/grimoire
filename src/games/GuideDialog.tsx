import type { Session } from '@/sessions/model'
import { ArrowLeft, ChevronRight, LifeBuoy, Search, X } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import type { StoryItemChoice } from '@/items/GiveItemDialog'
import { cn } from '@/lib/utils'
import type { Draft, Mode } from '@/preparation/model'
import { readStory, type KeeperScene, type KeeperStory } from '@/preparation/story'
import type { StoryContent } from '@/stories/api'
import { NpcBlock, SceneBlock, SceneStep } from '@/tools/scenarios/ScenarioPage'
import { anchor, namesOf, StoryNames, StoryText } from '@/tools/scenarios/StoryText'
import { buildIndex, categories, helpTopics, search, type Category, type Entry } from './guide'
import type { TableMember } from './TableLinksDialog'

interface Props {
  seen?: Session['discoveries']
  content: StoryContent
  sceneId?: string
  draft?: Draft
  unavailable: boolean
  party: TableMember[]
  items: StoryItemChoice[]
  mode: Mode
  setMode: (mode: Mode) => void
  close: () => void
  showSheet: (id: string) => void
}

function Preview({ entry, story, sheet }: { entry: Entry; story: KeeperStory; sheet: () => void }) {
  const t = useT()
  if (entry.kind === 'scene') {
    const scenes = story.acts.flatMap((act) => act.scenes)
    const i = scenes.findIndex((s) => s.id === entry.id)
    if (i !== -1) return <SceneBlock scene={scenes[i]} number={String(i + 1)} story={story} />
  }
  if (entry.kind === 'npc') {
    const npc = story.npcs.find((n) => n.id === entry.id)
    if (npc) return <ul><NpcBlock npc={npc} /></ul>
  }
  return (
    <div className="space-y-3">
      <p className="eyebrow">{categories(t)[entry.kind]}</p>
      <h3 className="font-heading text-2xl">{entry.title}</h3>
      {entry.lines.map((line, i) => <p key={i} className="font-serif text-xl leading-relaxed whitespace-pre-wrap">
        {entry.kind === 'clue' || entry.kind === 'handout' ? <StoryText text={line} /> : line}
      </p>)}
      {entry.kind === 'investigator' && <Button onClick={sheet}>{t('Ouvrir la fiche')}</Button>}
      {entry.kind === 'handout' && !entry.lines.length && <p>{t('Consulte le document dans le panneau de la scène.')}</p>}
    </div>
  )
}

function Help({ story, scene, seen, rules }: { seen?: Session['discoveries']; story: KeeperStory; scene?: KeeperScene; rules: () => void }) {
  const t = useT()
  const [picked, setPicked] = useState(0)
  const topics = helpTopics(t, story, scene, seen)
  const response = topics[picked]
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {topics.map(({ label }, i) => (
          <Button size="sm" key={label} variant={i === picked ? 'default' : 'outline'} aria-pressed={i === picked}
            className="h-auto min-h-9 whitespace-normal" onClick={() => setPicked(i)}>{label}</Button>
        ))}
        <Button size="sm" variant="outline" className="min-h-9" onClick={rules}>{t('Une question de règles')}</Button>
      </div>
      <section className="space-y-3 border-l-2 border-gold pl-4" aria-live="polite">
        <h3 className="font-heading text-xl">{response.label}</h3>
        <p>{response.advice}</p>
        {response.example && <p className="font-serif text-xl leading-relaxed"><StoryText text={response.example} /></p>}
      </section>
    </div>
  )
}

export function GuideDialog({ seen, content, sceneId, draft, unavailable, party, items, mode, setMode, close, showSheet }: Props) {
  const t = useT()
  const story = useMemo(() => readStory(content), [content])
  const scene = story?.acts.flatMap((a) => a.scenes).find((s) => s.id === sceneId) ?? story?.acts[0]?.scenes[0]
  const firstCheck = scene?.flow.find((step) => (step.roll || step.test) && (step.success || step.failure))
  const index = useMemo(() => story ? buildIndex(t, { story, scene, notes: draft?.notes, party, items }) : [],
    [story, scene, draft, party, items, t])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category>()
  const [detail, setDetail] = useState<Entry>()
  const [help, setHelp] = useState(false)
  const [cursor, setCursor] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const labels = categories(t)
  const searching = !detail && !help && (!!category || !!query.trim())
  const results = searching ? search(index, query, category) : []
  const notes = scene && draft?.notes[`scene:${scene.id}`]

  function reset() {
    setHelp(false)
    setDetail(undefined)
    setCursor(0)
    if (panel.current) panel.current.scrollTop = 0
    input.current?.focus()
  }

  function browse(kind?: Category) {
    reset()
    setCategory(kind)
    setQuery('')
  }

  function preview(entry: Entry) {
    setDetail(entry)
    requestAnimationFrame(() => { panel.current?.scrollTo(0, 0); panel.current?.focus() })
  }

  function follow(target: string) {
    const entry = index.find((e) => ['npc', 'handout', 'scene'].includes(e.kind)
      && anchor(e.kind as 'npc' | 'handout' | 'scene', e.id) === target)
    if (entry) preview(entry)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent initialFocus={input} className="flex max-h-[90svh] min-w-0 flex-col gap-4 overflow-hidden p-5 sm:max-w-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pr-7">
          <div>
            <DialogTitle className="font-heading text-2xl">{t('Guide du gardien')}</DialogTitle>
            <DialogDescription>{t('Aperçu privé · rien n’est montré aux joueurs.')}</DialogDescription>
          </div>
          <NativeSelect aria-label={t('Aide pendant la partie')} value={mode} onChange={(e) => { setMode(e.target.value as Mode); browse() }}>
            <option value="guided">{t('Guidé')}</option>
            <option value="standard">{t('Standard')}</option>
            <option value="expert">{t('Expert')}</option>
          </NativeSelect>
        </div>
        {unavailable && <p role="status">{t('Les notes de préparation sont indisponibles.')}</p>}
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input ref={input} role="combobox" aria-expanded={searching} aria-controls={searching ? id : undefined}
            aria-autocomplete="list" aria-activedescendant={results[cursor] ? `${id}-${cursor}` : undefined}
            aria-label={t('Rechercher dans la partie')} className="h-11 pr-11 pl-11"
            placeholder={t('Scène, indice, nom, règle, objet, son…')} value={query} onChange={(e) => {
              reset()
              setQuery(e.target.value)
            }} onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return
              if (e.key === 'Enter' && results[cursor]) {
                e.preventDefault()
                preview(results[cursor])
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
                setCursor(next)
                document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' })
              }
            }} />
          {(query || category) && <Button variant="ghost" size="icon" className="absolute top-1 right-1"
            aria-label={t('Effacer la recherche')} onClick={() => browse()}><X /></Button>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button size="sm" variant={help ? 'default' : 'outline'} aria-pressed={help} onClick={() => {
            browse()
            setHelp(!help)
          }}><LifeBuoy />{t('Je bloque')}</Button>
          {(Object.keys(labels) as Category[]).map((key) => (
            <button type="button" className={cn('px-2 py-1.5 text-sm text-muted-foreground hover:text-gold',
              category === key && 'bg-gold/10 text-gold')} key={key} aria-pressed={category === key}
              onClick={() => browse(category === key ? undefined : key)}>{labels[key]}</button>
          ))}
        </div>
        <div tabIndex={-1} ref={panel} className="min-h-28 min-w-0 overflow-y-auto overscroll-contain border-t border-gold/30 pt-4 pr-1 wrap-anywhere outline-none">
          {!story ? <p>{t('Impossible de charger le dossier.')}</p> : (
            <StoryNames value={{ ...namesOf(story), follow }}>
              {detail ? (
                <div className="space-y-4">
                  <Button size="sm" variant="ghost" onClick={reset}><ArrowLeft /> {t('Retour au guide')}</Button>
                  <Preview entry={detail} story={story} sheet={() => { close(); showSheet(detail.id) }} />
                </div>
              ) : help ? <Help seen={seen} story={story} scene={scene} rules={() => browse('rule')} />
                : searching ? (
                  <>
                    {!results.length && <p role="status">{t('Aucun résultat. Essaie un autre mot ou une autre catégorie.')}</p>}
                    <div id={id} role="listbox" aria-label={t('Résultats')}>
                      {results.map((entry, i) => (
                        <button key={i} id={`${id}-${i}`} role="option" aria-selected={cursor === i} tabIndex={-1}
                          className="flex min-h-11 w-full items-center gap-3 border-b border-border px-3 py-2 text-left hover:bg-gold/5 aria-selected:bg-gold/10"
                          onClick={() => preview(entry)}>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs text-gold">{labels[entry.kind]}{entry.here && ` · ${t('En jeu')}`}</span>
                            <span className="line-clamp-2 font-serif text-lg leading-tight">{entry.title}</span>
                          </span>
                          <ChevronRight className="size-4 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </>
                ) : mode === 'expert' ? (
                  <p className="text-muted-foreground">{t('Tape un mot, puis utilise les flèches et Entrée pour consulter un résultat.')}</p>
                ) : (
                  <section className="space-y-3">
                    <p className="eyebrow">{t('Scène en cours')}</p>
                    <h3 className="font-heading text-2xl">{scene?.title}</h3>
                    {scene?.lead && <p className="font-serif text-xl"><StoryText text={scene.lead} /></p>}
                    {mode === 'guided' && (
                      <div className="space-y-2 border-l-2 border-gold pl-3">
                        <p>{t('Décris le lieu, puis demande à chacun ce qu’il fait. Si le groupe hésite, ouvre « Je bloque ».')}</p>
                        {firstCheck && (
                          <details>
                            <summary className="cursor-pointer text-gold">{t('Premier jet possible dans cette scène')}</summary>
                            <ul className="mt-2">
                              <SceneStep step={firstCheck} npcName={(id) => story.npcs.find((npc) => npc.id === id)?.name ?? id} />
                            </ul>
                          </details>
                        )}
                      </div>
                    )}
                    {scene && <div className="flex flex-wrap gap-2">
                      {scene.npcs.map((npc) => story.npcs.find((n) => n.id === npc)).map((npc) => npc &&
                        <Button variant="outline" key={npc.id} onClick={() => follow(anchor('npc', npc.id))}>{npc.name}</Button>)}
                    </div>}
                    {(notes || draft?.notes.general) && <div className="space-y-2">
                      <p className="eyebrow">{t('Mes notes privées')}</p>
                      {notes && <p className="whitespace-pre-wrap">{notes}</p>}
                      {draft?.notes.general && <p className="whitespace-pre-wrap">{draft.notes.general}</p>}
                    </div>}
                  </section>
                )}
            </StoryNames>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
