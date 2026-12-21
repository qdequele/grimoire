import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { Section } from '@/sessions/Common'
import { Block, Choice, Text, Toggle, type Fields } from './Fields'
import { PathMap } from './PathMap'
import { links } from './links'
import { emptyGraph, newId, openingScenes, type Graph } from './graph'

export function Routes({ book, change }: Fields) {
  const t = useT()
  const graph = book.investigation ?? emptyGraph()
  const scenes = book.acts.flatMap((a) => a.scenes)
  const reachable = openingScenes(scenes)
  const [discovered, mark] = useState<string[]>([])
  const [blocked, block] = useState<string[]>([])
  const [rehearse, toggle] = useState(false)
  const learned = graph.conclusions.filter((c) =>
    graph.clues.some((x) => !x.decoy && x.conclusion === c.id && discovered.includes(x.id)),
  )
  const edit = (fn: (g: Graph) => void) => change((b) => fn((b.investigation ??= emptyGraph())))
  const addFact = (title: string, source?: string, backup?: string) =>
    edit((g) => {
      const id = newId('fact')
      g.conclusions.push({ id, title })
      if (source)
        g.clues.push({
          id: newId('clue'),
          conclusion: id,
          source,
          text: title,
          backup,
          scene: scenes[0]?.id ?? '',
          requires: [],
        })
    })
  const factName = (id: string) => graph.conclusions.find((c) => c.id === id)?.title ?? '?'
  return (
    <div className="space-y-7">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t(
            'Chaque conclusion peut avoir plusieurs sources. Les conditions d’un indice doivent toutes être remplies.',
          )}
        </p>
        <Button
          variant="outline"
          aria-pressed={rehearse}
          onClick={() => {
            toggle(!rehearse)
            mark([])
            block([])
          }}
        >
          {rehearse ? t('Retour à l’écriture') : t('Essayer un parcours')}
        </Button>
        {rehearse ? (
          <div className="space-y-4">
            <p>{t('Répétition privée. Ces choix restent ici.')}</p>
            <div className="space-y-2 border-l-2 border-gold pl-4" role="status">
              {learned.map((c) => (
                <p key={c.id} className="font-heading text-xl">
                  {c.ending && t('Fin atteinte') + ' · '}
                  {c.title}
                </p>
              ))}
            </div>
            {graph.clues
              .filter(
                (x) =>
                  reachable.has(x.scene) &&
                  !discovered.includes(x.id) &&
                  x.requires.every((id) => learned.some((c) => c.id === id)),
              )
              .map((x) => (
                <div className="space-y-3 border border-gold/25 p-4" key={x.id}>
                  <p className="eyebrow">{scenes.find((s) => s.id === x.scene)?.title}</p>
                  <p>{blocked.includes(x.id) ? x.backup || t('Cette piste est perdue.') : x.text}</p>
                  {(!blocked.includes(x.id) || x.backup) && (
                    <Button onClick={() => mark([...discovered, x.id])}>{t('Découvrir')}</Button>
                  )}
                  {x.gated && !blocked.includes(x.id) && (
                    <Button variant="ghost" onClick={() => block([...blocked, x.id])}>
                      {t('Simuler un échec')}
                    </Button>
                  )}
                </div>
              ))}
            <Button
              variant="outline"
              onClick={() => {
                mark([])
                block([])
              }}
            >
              {t('Recommencer')}
            </Button>
          </div>
        ) : (
          <>
            {import.meta.env.VITE_CLUE_MAP !== 'false' && <PathMap graph={graph} scenes={reachable} />}
            {!!graph.clues.length && (
              <details className="space-y-3">
                <summary className="cursor-pointer text-sm text-gold">
                  {t('Parcourir les pistes en liste')}
                </summary>
                <ol className="space-y-2">
                  {graph.clues.map((x) => (
                    <li className="flex flex-wrap items-center gap-2 text-sm" key={x.id}>
                      <span className="text-muted-foreground">
                        {x.requires.length ? x.requires.map(factName).join(' + ') : t('Ouverture')}
                      </span>
                      <span aria-hidden="true">→</span>
                      <a className="border border-gold/30 bg-gold/5 px-3 py-2" href={`#${x.id}`}>
                        {x.text || t('Indice {n}', { n: graph.clues.indexOf(x) + 1 })}
                      </a>
                      <span aria-hidden="true">{x.decoy ? '×' : '→'}</span>
                      <a className="text-gold underline" href={`#${x.conclusion}`}>
                        {factName(x.conclusion)}
                      </a>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
      </div>
      {!rehearse && (
        <>
          {!graph.conclusions.length && (
            <div className="flex flex-wrap gap-2">
              {book.knowledge?.map((row, i) => (
                <Button
                  key={i}
                  size="sm"
                  variant="outline"
                  onClick={() => addFact(row.need, row.best, row.backup)}
                >
                  {t('Reprendre la piste {n}', { n: i + 1 })}
                </Button>
              ))}
              {book.overview?.mustNotMiss?.map((item, i) => (
                <Button key={i} variant="outline" size="sm" onClick={() => addFact(item)}>
                  {t('Reprendre l’indice {n}', { n: i + 1 })}
                </Button>
              ))}
            </div>
          )}
          <Section title={t('Conclusions et fins')}>
            {graph.conclusions.map((c, i) => (
              <Block
                key={c.id}
                id={c.id}
                title={c.title}
                repair={{ book, kind: 'fact', ids: [c.id] }}
                remove={(replacement) =>
                  change((b) => {
                    links(b, { kind: 'fact', ids: [c.id] }, replacement)
                    b.investigation!.conclusions.splice(i, 1)
                  })
                }
              >
                <Text
                  label={t('Fait à établir')}
                  value={c.title}
                  set={(v) =>
                    edit((g) => {
                      g.conclusions[i].title = v
                    })
                  }
                />
                <Toggle
                  label={t('Fin possible')}
                  checked={c.ending}
                  set={(v) =>
                    edit((g) => {
                      g.conclusions[i].ending = v
                    })
                  }
                />
                <Text
                  label={t('Impasse volontaire · justification')}
                  value={c.exception}
                  set={(v) =>
                    edit((g) => {
                      g.conclusions[i].exception = v
                    })
                  }
                />
                <Button
                  variant="outline"
                  onClick={() =>
                    edit((g) => {
                      g.clues.push({
                        id: newId('clue'),
                        text: '',
                        scene: scenes[0]?.id ?? '',
                        conclusion: c.id,
                        requires: [],
                      })
                    })
                  }
                >
                  {t('Ajouter une piste vers ce fait')}
                </Button>
              </Block>
            ))}
            <Button onClick={() => addFact(t('Nouvelle conclusion'))}>{t('Ajouter une conclusion')}</Button>
          </Section>
          <Section title={t('Indices')}>
            {graph.clues.map((x, i) => {
              const update = (fn: (row: Graph['clues'][number]) => void) => edit((g) => fn(g.clues[i]))
              return (
                <Block
                  key={x.id}
                  id={x.id}
                  title={t('Indice {n}', { n: i + 1 })}
                  remove={() =>
                    edit((g) => {
                      g.clues.splice(i, 1)
                    })
                  }
                >
                  <Text
                    label={t('Ce que le groupe peut apprendre')}
                    long
                    value={x.text}
                    set={(v) =>
                      update((row) => {
                        row.text = v
                      })
                    }
                  />
                  <Choice
                    label={t('Scène associée')}
                    value={x.scene}
                    options={scenes.map((s) => [s.id, s.title])}
                    set={(v) =>
                      update((row) => {
                        row.scene = v
                      })
                    }
                  />
                  <Choice
                    label={t('Fait à établir')}
                    value={x.conclusion}
                    options={graph.conclusions.map((c) => [c.id, c.title])}
                    set={(v) =>
                      update((row) => {
                        row.conclusion = v
                      })
                    }
                  />
                  <fieldset>
                    <legend className="eyebrow">{t('Faits nécessaires')}</legend>
                    {[...new Set([...graph.conclusions.map((c) => c.id), ...x.requires])].map((id) => (
                      <Toggle
                        key={id}
                        label={factName(id)}
                        checked={x.requires.includes(id)}
                        set={(v) =>
                          update((row) => {
                            row.requires = v ? [...x.requires, id] : x.requires.filter((o) => o !== id)
                          })
                        }
                      />
                    ))}
                  </fieldset>
                  <Text
                    label={t('Source principale')}
                    value={x.source}
                    set={(v) =>
                      update((row) => {
                        row.source = v
                      })
                    }
                  />
                  <Toggle
                    label={t('Dépend d’un jet')}
                    checked={x.gated}
                    set={(v) =>
                      update((row) => {
                        row.gated = v
                      })
                    }
                  />
                  <Text
                    label={t('Piste de secours')}
                    value={x.backup}
                    set={(v) =>
                      update((row) => {
                        row.backup = v
                      })
                    }
                  />
                  <Toggle
                    label={t('Fausse piste')}
                    checked={x.decoy}
                    set={(v) =>
                      update((row) => {
                        row.decoy = v
                      })
                    }
                  />
                </Block>
              )
            })}
          </Section>
        </>
      )}
    </div>
  )
}
