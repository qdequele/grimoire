import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import { parseMapDoc } from '@/maps/kit/model'
import { randomMap } from '@/maps/kit/random'
import type { Room } from './api'
import { Section } from './Common'
import type { PlayerView } from '@/writing/graph'
import { previewMap, type Crop } from './stage'

export interface Point {
  x: number
  y: number
}
const paint: Record<string, string> = {
  '#': '#4d4036',
  '.': '#d7c6a5',
  d: '#996745',
  w: '#93c4d2',
  '~': '#637e91',
  '"': '#899678',
  '=': '#887e76',
  ':': '#b2946f',
  '+': '#b4a893',
}
export function Plan({
  tiles,
  title,
  zoom = 1,
  mark,
  select,
  rect,
}: {
  tiles: string[]
  title: string
  zoom?: number
  mark?: Point
  select?: (p: Point) => void
  rect?: Crop
}) {
  const size = 20 * zoom
  const w = tiles[0]?.length ?? 0
  if (!w) return null
  return (
    <div className="max-w-full overflow-auto bg-black/20" tabIndex={0} role="group" aria-label={title}>
      <svg
        role="img"
        aria-label={title}
        className={select ? 'mx-auto cursor-crosshair' : 'mx-auto'}
        width={size * w}
        height={size * tiles.length}
        viewBox={`0 0 ${w * 20} ${tiles.length * 20}`}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          select?.({
            x: Math.floor(((event.clientX - box.x) * w) / box.width),
            y: Math.floor(((event.clientY - box.y) * tiles.length) / box.height),
          })
        }}
      >
        {tiles.map((row, y) =>
          Array.from(row, (tile, x) => (
            <g key={y + '-' + x} transform={`translate(${x * 20},${y * 20})`}>
              <rect
                width="20"
                height="20"
                fill={paint[tile] ?? 'transparent'}
                stroke="#1b1916"
                strokeWidth="0.5"
              />
              {tile === 'd' && (
                <path d="M2 18V2H18V18 M5 18V5H15V18" fill="none" stroke="#291608" strokeWidth="1.5" />
              )}
              {tile === 'w' && <path d="M2 8H18M2 12H18" stroke="#30302d" strokeWidth="2" />}
              {mark?.x === x && mark.y === y && (
                <circle cx="10" cy="10" r="8" stroke="white" fill="#ba3831" strokeWidth="2" />
              )}
            </g>
          )),
        )}
        {rect && (
          <rect
            x={rect.x * 20 + 1}
            y={rect.y * 20 + 1}
            width={rect.w * 20 - 2}
            height={rect.h * 20 - 2}
            stroke="#fdd365"
            fill="#e1ae3733"
            strokeWidth="2"
          />
        )}
      </svg>
    </div>
  )
}

type CutProps =
  | { room: Room; save?: never; initial?: PlayerView }
  | { room?: never; save: (view: PlayerView) => void; initial?: never }

export function MapCut({ room, save, initial }: CutProps) {
  const t = useT()
  const revision = room?.session.stage?.revision ?? 0
  const [source] = useState(() => {
    if (initial)
      return {
        doc: {
          cols: initial.tiles[0].length,
          rows: initial.tiles.length,
          ground: initial.tiles,
          secret: undefined,
        },
        sample: false,
      }
    try {
      const raw = localStorage.getItem('grimoire-map-app')
      if (raw) return { doc: parseMapDoc(JSON.parse(raw)).doc, sample: false }
    } catch {
      /* Local storage may be disabled. */
    }
    return { doc: randomMap('building', 7, t.lang), sample: true }
  })
  const { doc } = source
  const [title, name] = useState(initial?.title ?? '')
  const [note, type] = useState(initial?.note ?? '')
  const [rect, resize] = useState({ x: 0, y: 0, w: initial ? doc.cols : 5, h: initial ? doc.rows : 5 })
  const [reviewed, review] = useState<number>()
  const preview = revision === reviewed
  const ask = (on: boolean) => review(on ? revision : undefined)
  const map = { ground: doc.ground, secret: doc.secret, ...rect }
  const tiles = previewMap(doc, rect)
  const labels = { x: t('Colonne'), y: t('Ligne'), w: t('Largeur'), h: t('Hauteur') }
  return (
    <Section title={save ? t('Préparer une salle pour les joueurs') : t('Dévoiler une partie du plan')}>
      {initial ? (
        <p className="text-sm">
          {t('Cette salle vient de la version jouée. Aucun autre lieu du récit ne sera montré.')}
        </p>
      ) : (
        <p className="text-sm">
          {source.sample
            ? t('Exemple de plan. Ouvre l’éditeur pour dessiner le tien puis reviens ici.')
            : t('Plan de cet appareil. Place le coin supérieur gauche puis règle la taille.')}{' '}
          <Link to="/stories/maps" target="_blank" rel="noreferrer" className="text-gold underline">
            {t('Plans')} ↗
          </Link>
        </p>
      )}
      {!preview && (
        <>
          <Plan
            tiles={previewMap(doc, { x: 0, y: 0, w: doc.cols, h: doc.rows })}
            rect={rect}
            zoom={0.75}
            title={t('Découpe privée')}
            select={(p) =>
              resize({ ...rect, ...p, w: Math.min(doc.cols - p.x, rect.w), h: Math.min(doc.rows - p.y, rect.h) })
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(Object.keys(labels) as Array<keyof Crop>).map((k) => {
              const step = k === 'x' || k === 'y' ? 1 : 0
              return (
                <label key={k} className="text-sm">
                  {labels[k]}
                  <Input
                    type="number"
                    min={1}
                    max={k === 'x' || k === 'w' ? doc.cols : doc.rows}
                    value={rect[k] + step}
                    onChange={(e) => resize({ ...rect, [k]: Number(e.target.value) - step })}
                  />
                </label>
              )
            })}
          </div>
          <label className="block text-sm">
            {t('Nom public de la salle')}
            <Input value={title} onChange={(e) => name(e.target.value)} maxLength={90} />
          </label>
          <label className="block text-sm">
            {t('Décris ce que les joueurs voient')}
            <Textarea maxLength={800} value={note} onChange={(e) => type(e.target.value)} />
          </label>
          <p className="text-sm">
            {t(
              'Seuls le terrain visible et ton texte seront transmis. Les objets et légendes du plan restent privés.',
            )}
          </p>
        </>
      )}
      {reviewed !== undefined && !preview && (
        <p role="status">{t('La table a changé. Vérifie l’aperçu puis réessaie.')}</p>
      )}
      {preview && (
        <>
          <h4 className="font-heading text-xl">{title}</h4>
          <Plan tiles={tiles} title={title} />
          <p>{note}</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={
            !tiles.length ||
            !title.trim() ||
            !note.trim() ||
            (!!room && (room.busy || room.session.phase !== 'live'))
          }
          onClick={async () => {
            if (!preview) ask(true)
            else if (save) save({ title, note, tiles })
            else if (
              await room.act('stage', {
                action: 'reveal',
                stageVersion: revision,
                confirm: true,
                map,
                title,
                note,
              })
            ) {
              name('')
              type('')
              ask(false)
            }
          }}
        >
          {save
            ? preview
              ? t('Garder cet extrait dans le brouillon')
              : t('Aperçu joueur')
            : preview
              ? t('Montrer à la table')
              : t('Vérifier avant l’envoi')}
        </Button>
        {preview && (
          <Button variant="outline" onClick={() => ask(false)}>
            {t('Modifier')}
          </Button>
        )}
      </div>
    </Section>
  )
}
