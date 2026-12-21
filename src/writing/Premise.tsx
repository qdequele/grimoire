import { useT } from '@/i18n/t'
import { Input } from '@/components/ui/input'
import { Choice, Text, type Fields } from './Fields'

export function Premise({ book, change }: Fields) {
  const t = useT()
  const m = book.meta
  return (
    <div className="space-y-5">
      <Text
        anchor="title"
        label={t('Titre de l’enquête')}
        value={m.title}
        set={(v) =>
          change((b) => {
            b.meta.title = v
          })
        }
      />
      <Text
        label={t('Accroche sans révélations')}
        value={m.summary}
        long
        set={(v) =>
          change((b) => {
            b.meta.summary = v
          })
        }
      />
      <Text
        anchor="secret"
        label={t('La vérité · gardien uniquement')}
        value={book.overview?.secret}
        long
        hint={t('Que s’est-il passé et que se passera-t-il si personne n’agit ?')}
        set={(v) =>
          change((b) => {
            ;(b.overview ??= {}).secret = v
          })
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice
          label={t('Langue du récit')}
          value={m.lang}
          options={[
            ['fr', 'Français'],
            ['en', 'English'],
          ]}
          set={(v) =>
            change((b) => {
              b.meta.lang = v
            })
          }
        />
        <Text
          label={t('Durée indicative')}
          value={m.duration}
          hint="2–3 h"
          set={(v) =>
            change((b) => {
              b.meta.duration = v
            })
          }
        />
        <Text
          label={t('Époque')}
          value={m.era}
          set={(v) =>
            change((b) => {
              b.meta.era = v
            })
          }
        />
        <Text
          label={t('Cadre')}
          value={m.setting}
          set={(v) =>
            change((b) => {
              b.meta.setting = v
            })
          }
        />
        {(['min', 'max'] as const).map((field) => (
          <label className="text-sm" key={field}>
            {field === 'min' ? t('Joueurs minimum') : t('Joueurs maximum')}
            <Input
              type="number"
              min={1}
              max={12}
              value={m.players?.[field] ?? ''}
              onChange={(e) =>
                change((b) => {
                  const players = (b.meta.players ??= {})
                  if (e.target.value) players[field] = Number(e.target.value)
                  else delete players[field]
                })
              }
            />
          </label>
        ))}
      </div>
      <Text
        label={t('Thèmes sensibles · un par ligne')}
        long
        value={m.contentWarnings?.join('\n')}
        set={(v) =>
          change((b) => {
            b.meta.contentWarnings = v.split('\n')
          })
        }
      />
      <Text
        label={t('À ne pas manquer')}
        long
        value={book.overview?.mustNotMiss?.join('\n')}
        set={(v) =>
          change((b) => {
            ;(b.overview ??= {}).mustNotMiss = v.split('\n')
          })
        }
      />
      <Text
        label={t('Si les joueurs bloquent')}
        long
        value={book.overview?.ifStuck?.join('\n')}
        set={(v) =>
          change((b) => {
            ;(b.overview ??= {}).ifStuck = v.split('\n')
          })
        }
      />
    </div>
  )
}
