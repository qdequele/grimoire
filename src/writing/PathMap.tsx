import { useId, useState } from 'react'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import { layers, type Graph } from './graph'

interface Node {
  key: string
  id: string
  kind: string
  text: string
  column: number
  blocked: boolean
  end?: boolean
}

/** Alternate clue and conclusion columns by earliest possible discovery.
 * Dead ends still get a column so a circular route can be repaired in place. */
export function PathMap({ graph, scenes }: { graph: Graph; scenes: Set<string> }) {
  const t = useT()
  const [focus, highlight] = useState('')
  const marker = useId()
  const depths = layers(graph, scenes)
  const blocked = [...depths.values()].reduce((max, n) => Math.max(max, n), 0)
  const clues = graph.clues.map((c, i) => {
    const at = c.requires.reduce((n, id) => Math.max(n, depths.get(id) ?? Infinity), 0)
    const valid = Number.isFinite(at) && scenes.has(c.scene) && !!c.text.trim()
    return {
      key: 'clue/' + c.id,
      id: c.id,
      text: c.text,
      kind: c.decoy ? t('Fausse piste') : t('Indice {n}', { n: i + 1 }),
      blocked: !valid,
      column: valid ? at * 2 : blocked * 2,
    }
  })
  const facts = graph.conclusions.map((c) => ({
    key: 'fact/' + c.id,
    id: c.id,
    text: c.title,
    kind: c.ending ? t('Fin possible') : t('Fait à établir'),
    end: c.ending,
    blocked: !depths.has(c.id),
    column: 2 * (depths.get(c.id) ?? blocked + 1) - 1,
  }))
  const rows = new Map<number, Node[]>()
  for (const node of [...clues, ...facts]) {
    if (!rows.has(node.column)) rows.set(node.column, [])
    rows.get(node.column)!.push(node)
  }
  // Sequence the rows symmetrically around each column's horizontal centre line.
  const cardWidth = 158,
    cardHeight = 132,
    gutter = 34,
    rowHeight = cardHeight + 16
  const height = [...rows.values()].reduce((n, r) => Math.max(n, r.length), 0) * rowHeight + 24
  const columns = [...rows.keys()].sort((a, b) => a - b)
  const width = columns.length * (cardWidth + gutter)
  const nodes = columns.flatMap((column, i) => {
    const items = rows.get(column)!
    return items.map((node, j) => ({
      ...node,
      x: gutter / 2 + (cardWidth + gutter) * i,
      y: (height - items.length * rowHeight) / 2 + rowHeight * j + 8,
    }))
  })
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const edges = graph.clues.flatMap((c) => [
    ...c.requires.map((id) => ({ from: 'fact/' + id, to: 'clue/' + c.id, decoy: false })),
    { from: 'clue/' + c.id, to: 'fact/' + c.conclusion, decoy: c.decoy },
  ])
  if (!nodes.length) return null
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {t('Suis les flèches jusqu’aux fins possibles. Sélectionne une carte pour la modifier.')}
      </p>
      <div
        role="group"
        aria-label={t('Carte de l’enquête')}
        className="max-h-[30rem] max-w-full overflow-auto border border-gold/25 bg-muted/25"
      >
        <div className="relative mx-auto" style={{ width, height }}>
          <svg className="absolute inset-0 text-gold" width={width} height={height} aria-hidden="true">
            <defs>
              <marker
                id={marker}
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M0 0L8 4L0 8Z" fill="currentColor" />
              </marker>
            </defs>
            {edges.map(({ from, to, decoy }, i) => {
              const a = byKey.get(from),
                b = byKey.get(to)
              if (!a || !b) return null
              const selected = a.key === focus || b.key === focus
              const x = a.x + cardWidth,
                y = a.y + cardHeight / 2,
                u = b.x - 2,
                v = b.y + cardHeight / 2
              const d =
                x < u
                  ? `M${x} ${y} C${x + gutter / 2} ${y}, ${u - gutter / 2} ${v}, ${u} ${v}`
                  : `M${x} ${y} h13 V${a.y - 8} H${u - 11} V${v} H${u}`
              return (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray={decoy ? '4 5' : undefined}
                  strokeWidth={selected ? 2.5 : 1.5}
                  opacity={selected ? 1 : focus ? 0.25 : 0.72}
                  markerEnd={`url(#${marker})`}
                />
              )
            })}
          </svg>
          {nodes.map((n) => (
            <a
              key={n.key}
              href={`#${n.id}`}
              title={n.text}
              className={cn(
                'absolute overflow-hidden border bg-card px-3 py-2 hover:border-gold focus-visible:ring-2 focus-visible:ring-gold',
                n.blocked
                  ? 'border-dashed border-destructive'
                  : n.end
                    ? 'border-gold bg-gold/10'
                    : 'border-gold/35',
              )}
              style={{ left: n.x, top: n.y, width: cardWidth, height: cardHeight }}
              onFocus={() => highlight(n.key)}
              onBlur={() => highlight('')}
              onMouseEnter={() => highlight(n.key)}
              onMouseLeave={() => highlight('')}
            >
              <span className="block truncate text-xs text-gold">
                {n.blocked ? t('Sans accès') + ' · ' : ''}
                {n.kind}
              </span>
              <span className="mt-1 line-clamp-5 font-serif text-base leading-[18px] wrap-anywhere">
                {n.text || '…'}
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}
