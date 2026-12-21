import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { SKILLS } from '@/rules/d100'
import { skillName } from '@/i18n/t'
import sounds from '../../spec/sounds.json'
import { links } from './links'
import { move, newId, type Chapter, type Step } from './graph'
import { Block, Choice, Text, Toggle, type Fields } from './Fields'

function Check({
  step,
  set,
  npcs,
}: {
  npcs: Array<[string, string]>
  step: Step
  set: (fn: (item: Step) => void) => void
}) {
  const t = useT()
  const roll = step.roll
  return (
    <>
      <Text
        label={t('Action proposée')}
        value={step.title}
        set={(v) =>
          set((f) => {
            f.title = v
          })
        }
      />
      <Text
        label={t('Situation et risque')}
        value={step.text}
        set={(v) =>
          set((f) => {
            f.text = v
          })
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          label={t('Type de jet')}
          optional
          value={roll?.type}
          options={[
            ['skill', t('Compétence')],
            ['san', t('SAN')],
            ['luck', t('Chance')],
            ['characteristic', t('Caractéristique')],
            ['opposed', t('Opposition')],
            ['group', t('Jet de groupe')],
            ['damage', t('Dégâts')],
          ]}
          set={(v) =>
            set((f) => {
              if (!v) delete f.roll
              else f.roll = { type: v as NonNullable<Step['roll']>['type'] }
            })
          }
        />
        {roll && (
          <Choice
            label={t('Difficulté')}
            value={roll.difficulty ?? 'regular'}
            options={[
              ['regular', t('Normale')],
              ['hard', t('Majeure')],
              ['extreme', t('Extrême')],
            ]}
            set={(v) =>
              set((f) => {
                f.roll!.difficulty = v as typeof roll.difficulty
              })
            }
          />
        )}
        {roll && ['skill', 'group', 'opposed', 'characteristic'].includes(roll.type) && (
          <Choice
            label={t('Compétence')}
            value={roll.options?.[0]}
            options={
              roll.type === 'characteristic'
                ? ['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'].map((key) => [key, key])
                : SKILLS.map(({ id }) => [id, skillName(t, id)])
            }
            set={(v) =>
              set((f) => {
                f.roll!.options = [v, ...(roll.options ?? []).slice(1)]
              })
            }
          />
        )}
        {roll && ['skill', 'group', 'opposed', 'characteristic'].includes(roll.type) && (
          <Choice
            label={t('Dés bonus ou malus')}
            value={String(roll.bonus ?? 0)}
            options={[-2, -1, 0, 1, 2].map((n) => [String(n), n > 0 ? '+' + n : String(n)])}
            set={(v) =>
              set((f) => {
                f.roll!.bonus = Number(v)
              })
            }
          />
        )}
        {roll?.type === 'opposed' && (
          <>
            <Choice
              label={t('PNJ adverse')}
              optional
              value={roll.against?.npc}
              options={npcs}
              set={(v) =>
                set((f) => {
                  if (v) f.roll!.against = { ...f.roll!.against, npc: v }
                  else delete f.roll!.against
                })
              }
            />
            {roll.against?.npc && (
              <Choice
                label={t('Compétence adverse')}
                optional
                value={roll.against.skill}
                options={SKILLS.map(({ id }) => [id, skillName(t, id)])}
                set={(v) =>
                  set((f) => {
                    if (v) f.roll!.against!.skill = v
                    else delete f.roll!.against!.skill
                  })
                }
              />
            )}
          </>
        )}
        {roll?.type === 'san' && (
          <Text
            label={t('SAN')}
            hint="0/1D4"
            value={roll.san}
            set={(v) =>
              set((f) => {
                f.roll!.san = v
              })
            }
          />
        )}
        {roll?.type === 'damage' && (
          <Text
            label={t('Dégâts')}
            hint="1D4"
            value={roll.dice}
            set={(v) =>
              set((f) => {
                f.roll!.dice = v
              })
            }
          />
        )}
      </div>
      <Text
        label={t('Si le jet réussit')}
        value={step.success}
        set={(v) =>
          set((f) => {
            f.success = v
          })
        }
      />
      <Text
        label={t('Si le jet rate')}
        value={step.failure}
        set={(v) =>
          set((f) => {
            f.failure = v
          })
        }
      />
      <Text
        label={t('Jet forcé raté')}
        value={step.pushed}
        set={(v) =>
          set((f) => {
            f.pushed = v
          })
        }
      />
    </>
  )
}

function SceneFields({ book, scene, set }: Fields & { scene: Chapter; set: (fn: (s: Chapter) => void) => void }) {
  const t = useT()
  const refs = {
    npcs: (book.npcs ?? []).map((a) => [a.id, a.name]),
    handouts: (book.handouts ?? []).map((a) => [a.id, a.title]),
    next: book.acts.flatMap((a) => a.scenes.filter((s) => s.id !== scene.id).map((s) => [s.id, s.title])),
  }
  return (
    <>
      <Text
        label={t('Titre de la scène')}
        value={scene.title}
        set={(v) =>
          set((s) => {
            s.title = v
          })
        }
      />
      <Text
        label={t('But de la scène')}
        value={scene.lead}
        set={(v) =>
          set((s) => {
            s.lead = v
          })
        }
      />
      <Text
        label={t('À lire aux joueurs')}
        value={scene.readAloud?.join('\n')}
        long
        set={(v) =>
          set((s) => {
            s.readAloud = v.split('\n')
          })
        }
      />
      <Toggle
        label={t('Scène facultative')}
        checked={scene.optional}
        set={(v) =>
          set((s) => {
            s.optional = v
          })
        }
      />
      <details>
        <summary className="cursor-pointer text-gold">{t('Liens, documents et ambiance')}</summary>
        <div className="mt-4 space-y-3">
          {(['npcs', 'handouts', 'next'] as const).map((key) => {
            const entries = refs[key]
            const selected = scene[key] ?? []
            return (
              <fieldset key={key} className="space-y-1">
                <legend className="eyebrow">
                  {key === 'npcs'
                    ? t('Personnages')
                    : key === 'handouts'
                      ? t('Documents')
                      : t('Scènes accessibles')}
                </legend>
                {key === 'next' && (
                  <Toggle
                    label={t('Suivre l’ordre des scènes')}
                    checked={!scene.next}
                    set={(on) =>
                      set((s) => {
                        if (on) delete s.next
                        else s.next = []
                      })
                    }
                  />
                )}
                {[
                  ...entries,
                  ...selected.filter((id) => !entries.some(([i]) => id === i)).map((id) => [id, id + ' ?']),
                ].map(([id, label]) => (
                  <Toggle
                    key={id}
                    label={label}
                    checked={selected.includes(id)}
                    set={(on) =>
                      set((s) => {
                        s[key] = on ? [...selected, id] : selected.filter((i) => i !== id)
                      })
                    }
                  />
                ))}
              </fieldset>
            )
          })}
          {(['ambience', 'sfx'] as const).map((key) => {
            const selected = scene[key] ?? []
            const known = [
              ...sounds[key].map((a) => [a.id, a.name[t.lang]]),
              ...(book.sounds ?? []).filter((s) => s.kind === key).map((s) => [s.id, s.name || s.id]),
            ]
            const missing = selected.filter((id) => !known.some(([k]) => k === id))
            return (
              <details key={key}>
                <summary className="cursor-pointer text-gold">
                  {key === 'ambience' ? t('Ambiances de la scène') : t('Effets sonores')} · {selected.length}
                </summary>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  {[...known, ...missing.map((id) => [id, id + ' ?'])].map(([id, label]) => (
                    <Toggle
                      key={id}
                      label={label}
                      checked={selected.includes(id)}
                      set={(on) =>
                        set((s) => {
                          s[key] = on ? [...selected, id] : selected.filter((k) => k !== id)
                        })
                      }
                    />
                  ))}
                </div>
              </details>
            )
          })}
        </div>
      </details>
      {(scene.flow ?? []).map((step, i) => (
        <details key={i} className="border-t border-gold/20 pt-3">
          <summary className="cursor-pointer">
            {i + 1} · {step.title || t('Jet')}
          </summary>
          <div className="mt-3 space-y-3 pl-3">
            <Check
              npcs={(book.npcs ?? []).map((npc) => [npc.id, npc.name])}
              step={step}
              set={(fn) => set((s) => fn(s.flow![i]))}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                set((s) => {
                  s.flow!.splice(i, 1)
                })
              }
            >
              {t('Retirer')}
            </Button>
          </div>
        </details>
      ))}
      <Button
        variant="outline"
        onClick={() =>
          set((s) => {
            ;(s.flow ??= []).push({ title: t('Jet') })
          })
        }
      >
        {t('Ajouter une action ou un jet')}
      </Button>
    </>
  )
}

export function Scenes(props: Fields) {
  const { book, change } = props
  const t = useT()
  return (
    <div className="min-w-0 space-y-6">
      {book.acts.map((act, i) => (
        <Block
          key={act.id}
          id={act.id}
          title={act.title}
          shift={(by) =>
            change((b) => {
              b.acts = move(b.acts, i, by)
            })
          }
          repair={{ book, kind: 'scene', ids: act.scenes.map((s) => s.id) }}
          remove={
            book.acts.length > 1
              ? (replacement) =>
                  change((b) => {
                    links(b, { kind: 'scene', ids: act.scenes.map((s) => s.id) }, replacement)
                    b.acts.splice(i, 1)
                  })
              : undefined
          }
        >
          <Text
            label={t('Titre de l’acte')}
            value={act.title}
            set={(v) =>
              change((b) => {
                b.acts[i].title = v
              })
            }
          />
          {act.scenes.map((s, j) => (
            <Block
              key={s.id}
              id={s.id}
              title={s.title}
              shift={(by) =>
                change((b) => {
                  b.acts[i].scenes = move(b.acts[i].scenes, j, by)
                })
              }
              repair={{ book, kind: 'scene', ids: [s.id] }}
              remove={(replacement) =>
                change((b) => {
                  links(b, { kind: 'scene', ids: [s.id] }, replacement)
                  b.acts[i].scenes.splice(j, 1)
                })
              }
            >
              <SceneFields {...props} scene={s} set={(fn) => change((b) => fn(b.acts[i].scenes[j]))} />
            </Block>
          ))}
          <Button
            variant="outline"
            onClick={() =>
              change((b) => {
                b.acts[i].scenes.push({ id: newId('scene'), title: t('Nouvelle scène') })
              })
            }
          >
            {t('Ajouter une scène')}
          </Button>
        </Block>
      ))}
      <Button
        onClick={() =>
          change((b) => {
            b.acts.push({ id: newId('act'), title: t('Nouvel acte'), scenes: [] })
          })
        }
      >
        {t('Ajouter un acte')}
      </Button>
    </div>
  )
}
