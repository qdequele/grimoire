import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import type { Room } from './api'
import { Section } from './Common'
import type { Stage } from './stage'
import type { Graph } from '@/writing/graph'
import { Plan, MapCut, type Point } from './MapCut'

export function Reveals({ stage, room }: { stage: Stage; room?: Room }) {
  const t = useT()
  const [zoom, set] = useState(1)
  const [target, edit] = useState('')
  const [original, remember] = useState('')
  const [note, type] = useState('')
  const [reset, ask] = useState(false)
  const [pos, position] = useState<Point>({ x: 0, y: 0 })
  const direct = (action: string, data: Record<string, unknown>) =>
    room?.act('stage', { action, stageVersion: stage.revision, ...data })
  if (!stage.rooms.length) return null
  return (
    <Section title={t('Salles révélées')}>
      <div className="flex flex-wrap gap-3">
        <NativeSelect value={zoom} onChange={(e) => set(Number(e.target.value))} aria-label={t('Zoom du plan')}>
          {[0.75, 1, 1.5, 2, 3].map((n) => (
            <option key={n} value={n}>
              {Math.round(n * 100)} %
            </option>
          ))}
        </NativeSelect>
        {room?.keeper && (
          <Button variant="outline" onClick={() => ask(!reset)}>
            {t('Effacer les salles')}
          </Button>
        )}
        {reset && (
          <Button variant="destructive" onClick={() => direct('reset', {})}>
            {t('Confirmer')}
          </Button>
        )}
      </div>
      {stage.rooms.map((zone) => {
        const mark = stage.pointer?.room === zone.id ? stage.pointer : undefined
        const pointing = target === zone.id && room?.session.phase === 'live'
        const valid =
          Number.isInteger(pos.x) &&
          Number.isInteger(pos.y) &&
          pos.x >= 0 &&
          pos.y >= 0 &&
          pos.x < zone.tiles[0].length &&
          pos.y < zone.tiles.length
        return (
          <article className="space-y-3" key={zone.id}>
            <h4 className="font-heading text-xl">{zone.title}</h4>
            <Plan
              tiles={zone.tiles}
              title={zone.title}
              zoom={zoom}
              mark={pointing && valid ? pos : mark}
              select={pointing ? position : undefined}
            />
            <p className="font-serif text-lg whitespace-pre-wrap">{zone.note}</p>
            {mark && (
              <p role="status">
                {mark.player
                  ? t('Un joueur désigne la colonne {x}, ligne {y}.', { x: mark.x + 1, y: mark.y + 1 })
                  : t('Le gardien désigne la colonne {x}, ligne {y}.', { x: mark.x + 1, y: mark.y + 1 })}
              </p>
            )}
            {room?.session.phase === 'live' &&
              (target === zone.id ? (
                <>
                  {room.keeper && (
                    <>
                      <Textarea
                        value={note}
                        maxLength={800}
                        onChange={(e) => type(e.target.value)}
                        aria-label={t('Annotation publique')}
                      />
                      {original !== zone.note && (
                        <p role="alert">{t('La table a changé. Vérifie l’aperçu puis réessaie.')}</p>
                      )}
                      <Button
                        disabled={!note.trim() || room.busy || original !== zone.note}
                        onClick={async () => {
                          if (await direct('annotate', { room: zone.id, note })) edit('')
                        }}
                      >
                        {t('Montrer à la table')}
                      </Button>
                    </>
                  )}
                  <p className="text-sm">
                    {t(
                      'Choisis une case sur le plan ou saisis ses coordonnées. Le repère sera visible par tous pendant six secondes.',
                    )}
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    {(['x', 'y'] as const).map((key) => (
                      <label key={key} className="text-sm">
                        {key === 'x' ? t('Colonne') : t('Ligne')}
                        <Input
                          className="w-16"
                          type="number"
                          min={1}
                          max={key === 'x' ? zone.tiles[0].length : zone.tiles.length}
                          value={pos[key] + 1}
                          onChange={(e) => position({ ...pos, [key]: Number(e.target.value) - 1 })}
                        />
                      </label>
                    ))}
                    <Button
                      variant="outline"
                      disabled={!valid || room.busy}
                      onClick={async () => {
                        if (await direct('point', { room: zone.id, ...pos })) edit('')
                      }}
                    >
                      {t('Montrer du doigt')}
                    </Button>
                    <Button variant="ghost" onClick={() => edit('')}>
                      {t('Annuler')}
                    </Button>
                  </div>
                </>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    edit(zone.id)
                    type(zone.note)
                    remember(zone.note)
                    position({ x: 0, y: 0 })
                  }}
                >
                  {room.keeper ? t('Annoter ou désigner une case') : t('Désigner une case')}
                </Button>
              ))}
          </article>
        )
      })}
    </Section>
  )
}

export function Cartography({ room, places = [] }: { room: Room; places?: Graph['places'] }) {
  const t = useT()
  const [place, select] = useState('')
  const prepared = places.filter((p) => p.playerView)
  return (
    <div className="space-y-6">
      {!!prepared.length && (
        <label className="block space-y-2 text-sm">
          {t('Plan à utiliser')}
          <NativeSelect className="w-full" value={place} onChange={(e) => select(e.target.value)}>
            <option value="">{t('Plan de cet appareil')}</option>
            {prepared.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · {p.playerView!.title}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <MapCut room={room} key={place} initial={prepared.find((p) => p.id === place)?.playerView} />
      <Reveals stage={room.session.stage!} room={room} />
    </div>
  )
}
