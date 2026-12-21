import { MapCut, Plan } from '@/sessions/MapCut'
import type { PlayerView } from './graph'
import { links } from './links'
import { ImageChoice } from './Media'
import type { PackRow } from '@/stories/packStorage'
import { printText } from './print'
import { Handout } from './Handout'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { Section } from '@/sessions/Common'
import { Block, Choice, Text, Toggle, type Fields } from './Fields'
import { emptyGraph, newId, type Graph } from './graph'

export function Cast({ book, change, pack }: Fields & { pack: PackRow }) {
  const t = useT()
  const scenes = book.acts.flatMap((a) => a.scenes)
  return (
    <div className="space-y-7">
      <Section title={t('Personnages')}>
        {book.npcs?.map((npc, i) => (
          <Block
            key={npc.id}
            id={npc.id}
            title={npc.name}
            repair={{ book, kind: 'npc', ids: [npc.id] }}
            remove={(replacement) =>
              change((b) => {
                links(b, { kind: 'npc', ids: [npc.id] }, replacement)
                b.npcs!.splice(i, 1)
              })
            }
          >
            <Text
              label={t('Nom')}
              value={npc.name}
              set={(v) =>
                change((b) => {
                  b.npcs![i].name = v
                })
              }
            />
            <Text
              label={t('Rôle et mobile')}
              value={npc.role}
              set={(v) =>
                change((b) => {
                  b.npcs![i].role = v
                })
              }
            />
            <Text
              label={t('Voix et comportement')}
              value={npc.personality}
              set={(v) =>
                change((b) => {
                  b.npcs![i].personality = v
                })
              }
            />
            <Text
              label={t('Ce que sait ce personnage')}
              value={npc.knows?.join('\n')}
              long
              set={(v) =>
                change((b) => {
                  b.npcs![i].knows = v.split('\n')
                })
              }
            />
          </Block>
        ))}
        <Button
          onClick={() =>
            change((b) => {
              ;(b.npcs ??= []).push({ id: newId('npc'), name: t('Nouveau témoin') })
            })
          }
        >
          {t('Ajouter un personnage')}
        </Button>
      </Section>
      <Section title={t('Lieux et menaces')}>
        {book.investigation?.places.map((p, i) => {
          const edit = (fn: (row: Graph['places'][number]) => void) =>
            change((b) => fn(b.investigation!.places[i]))
          return (
            <Block
              key={p.id}
              id={p.id}
              title={p.title}
              remove={() =>
                change((b) => {
                  b.investigation!.places.splice(i, 1)
                })
              }
            >
              <Text
                label={t('Nom')}
                value={p.title}
                set={(v) =>
                  edit((a) => {
                    a.title = v
                  })
                }
              />
              <Choice
                label={t('Scène associée')}
                value={p.scene}
                optional
                options={scenes.map((s) => [s.id, s.title])}
                set={(v) =>
                  edit((a) => {
                    if (v) a.scene = v
                    else delete a.scene
                  })
                }
              />
              <Text
                label={t('Description du lieu')}
                value={p.description}
                long
                set={(v) =>
                  edit((a) => {
                    a.description = v
                  })
                }
              />
              <Text
                label={t('Danger si personne n’agit')}
                value={p.danger}
                set={(v) =>
                  edit((a) => {
                    a.danger = v
                  })
                }
              />
              <ImageChoice
                label={t('Plan du pack')}
                value={p.map}
                pack={pack}
                alt={p.title}
                set={(v) =>
                  edit((a) => {
                    if (v) a.map = v
                    else delete a.map
                  })
                }
              />
              <LocationPlan
                current={p.playerView}
                set={(view) =>
                  edit((a) => {
                    if (view) a.playerView = view
                    else delete a.playerView
                  })
                }
              />
            </Block>
          )
        })}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() =>
              change((b) => {
                ;(b.investigation ??= emptyGraph()).places.push({ id: newId('place'), title: t('Nouveau lieu') })
              })
            }
          >
            {t('Ajouter un lieu')}
          </Button>
          <Link className="text-sm text-gold underline" to="/stories/maps" target="_blank">
            {t('Plans')}
          </Link>
        </div>
      </Section>
    </div>
  )
}

export function Roles({ book, change }: Fields) {
  const t = useT()
  return (
    <Section title={t('Motivations personnelles')}>
      <p>{t('Attribue les rôles pendant la préparation. Chaque secret est privé jusqu’à son envoi explicite.')}</p>
      {book.investigation?.roles.map((p, i) => {
        const edit = (fn: (row: Graph['roles'][number]) => void) => change((b) => fn(b.investigation!.roles[i]))
        return (
          <Block
            key={p.id}
            id={p.id}
            title={p.title}
            remove={() =>
              change((b) => {
                b.investigation!.roles.splice(i, 1)
              })
            }
          >
            <Text
              label={t('Rôle')}
              value={p.title}
              set={(v) =>
                edit((a) => {
                  a.title = v
                })
              }
            />
            <Text
              label={t('Lien avec le mystère ou le groupe')}
              value={p.connection}
              set={(v) =>
                edit((a) => {
                  a.connection = v
                })
              }
            />
            <Text
              label={t('Secret personnel')}
              value={p.secret}
              long
              set={(v) =>
                edit((a) => {
                  a.secret = v
                })
              }
            />
            <Text
              label={t('Objectif privé')}
              value={p.goal}
              set={(v) =>
                edit((a) => {
                  a.goal = v
                })
              }
            />
            <Toggle
              label={t('Rôle indispensable')}
              checked={p.required}
              set={(v) =>
                edit((a) => {
                  a.required = v
                })
              }
            />
          </Block>
        )
      })}
      <Button
        onClick={() =>
          change((b) => {
            ;(b.investigation ??= emptyGraph()).roles.push({ id: newId('role'), title: t('Nouveau rôle') })
          })
        }
      >
        {t('Ajouter un rôle')}
      </Button>
    </Section>
  )
}

type Style = Graph['props'][number]['style']

export function Props({ book, change, pack }: Fields & { pack: PackRow }) {
  const t = useT()
  const [style, set] = useState<Style>('letter')
  const [blocked, block] = useState(false)
  const types: Record<Style, [string, string]> = {
    letter: [t('Lettre'), t('Cher ami, je t’écris avant le départ du dernier train…')],
    report: [t('Rapport'), t('Observations du matin · Personnes entendues · Signature')],
    telegram: [t('Télégramme'), t('ARRIVÉE RETARDÉE STOP ATTENDEZ MES INSTRUCTIONS STOP')],
    news: [t('Article de presse'), t('Édition du soir · Les habitants signalent une étrange disparition…')],
  }
  const styles = Object.entries(types).map(([v, [text]]) => [v, text] as [string, string])
  return (
    <Section title={t('Documents')}>
      <div className="flex flex-wrap items-end gap-3">
        <Choice label={t('Modèle')} value={style} options={styles} set={(v) => set(v as Style)} />
        <Button
          onClick={() =>
            change((b) => {
              const id = newId('doc')
              ;(b.handouts ??= []).push({ id, title: types[style][0], text: types[style][1] })
              ;(b.investigation ??= emptyGraph()).props.push({ handout: id, style })
            })
          }
        >
          {t('Ajouter un document')}
        </Button>
      </div>
      {blocked && <p role="alert">{t('Autorise la fenêtre d’impression pour ce site.')}</p>}
      {book.handouts?.map((h, i) => {
        const prop = book.investigation?.props.find((p) => p.handout === h.id)
        const update = (fn: (p: Graph['props'][number]) => void) =>
          change((b) => {
            const list = (b.investigation ??= emptyGraph()).props
            const current = list.find((p) => p.handout === h.id)
            const card = current ?? { handout: h.id, style: 'letter' as const }
            fn(card)
            if (!current) list.push(card)
          })
        return (
          <Block
            id={h.id}
            key={h.id}
            title={h.title}
            repair={{ book, kind: 'doc', ids: [h.id] }}
            remove={(replacement) =>
              change((b) => {
                links(b, { kind: 'doc', ids: [h.id] }, replacement)
                b.handouts!.splice(i, 1)
                if (b.investigation)
                  b.investigation.props = b.investigation.props.filter((p) => p.handout !== h.id)
              })
            }
          >
            <Choice
              label={t('Présentation')}
              value={prop?.style}
              options={styles}
              optional={!prop}
              set={(v) => {
                if (v)
                  update((p) => {
                    p.style = v as Style
                  })
              }}
            />
            <Text
              label={t('Titre du message')}
              value={h.title}
              set={(v) =>
                change((b) => {
                  b.handouts![i].title = v
                })
              }
            />
            <Text
              label={t('Texte à montrer')}
              value={h.text}
              long
              set={(v) =>
                change((b) => {
                  b.handouts![i].text = v
                })
              }
            />
            <Choice
              label={t('Scène associée')}
              optional
              value={h.scene}
              options={book.acts.flatMap((a) => a.scenes.map((s) => [s.id, s.title] as [string, string]))}
              set={(v) =>
                change((b) => {
                  if (v) b.handouts![i].scene = v
                  else delete b.handouts![i].scene
                })
              }
            />
            <ImageChoice
              label={t('Image à joindre')}
              value={h.image}
              pack={pack}
              alt={h.title}
              set={(v) =>
                change((b) => {
                  if (v) b.handouts![i].image = v
                  else delete b.handouts![i].image
                })
              }
            />
            <Text
              label={t('Interprétation du gardien')}
              value={prop?.interpretation}
              set={(v) =>
                update((p) => {
                  p.interpretation = v
                })
              }
            />
            <Text
              label={t('Crédit du document')}
              value={prop?.credit}
              set={(v) =>
                update((p) => {
                  p.credit = v
                })
              }
            />
            <details>
              <summary className="cursor-pointer text-gold">{t('Aperçu joueur')}</summary>
              <div className="my-4">
                <Handout title={h.title} body={h.text ?? ''} template={prop?.style} />
              </div>
              <Button variant="outline" onClick={() => block(!printText(h.title, h.text ?? '', prop?.style))}>
                {t('Imprimer ce document')}
              </Button>
            </details>
          </Block>
        )
      })}
    </Section>
  )
}

function LocationPlan({ current, set }: { current?: PlayerView; set: (view?: PlayerView) => void }) {
  const t = useT()
  const [drawing, open] = useState(false)
  return (
    <div className="space-y-3 rounded-lg border border-gold/25 bg-black/10 p-4">
      <h4 className="font-heading text-lg text-gold">{t('Plan des joueurs')}</h4>
      <p className="text-sm">
        {t(
          'Seul l’extrait visible est conservé dans le brouillon. Tu choisiras quand le montrer pendant la séance.',
        )}
      </p>
      {current && !drawing && (
        <details className="space-y-2">
          <summary className="cursor-pointer">{current.title}</summary>
          <Plan tiles={current.tiles} title={current.title} />
          <p className="whitespace-pre-wrap">{current.note}</p>
        </details>
      )}
      {drawing ? (
        <>
          <MapCut
            save={(view) => {
              set(view)
              open(false)
            }}
          />
          <Button variant="outline" onClick={() => open(false)}>
            {t('Annuler')}
          </Button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => open(true)}>
            {current ? t('Remplacer le plan des joueurs') : t('Préparer un extrait du plan')}
          </Button>
          {current && (
            <Button variant="ghost" onClick={() => set()}>
              {t('Retirer l’extrait')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
