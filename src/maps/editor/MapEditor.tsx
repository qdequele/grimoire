import { publicAction } from '@/lib/analytics'
import { Download, Eye, EyeOff, FileJson, Image as ImageIcon, MousePointer2, Printer, Redo2, RotateCw, Shuffle, Square, Trash2, Type, Undo2, Upload, Eraser, Lock, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import type { Lang } from '@/settings/lang'
import { emptyMap, footprint, MAP_KINDS, MAP_LIMITS, parseMapDoc, snapToGrid, type MapDoc, type MapItem, type MapKind } from '../kit/model.ts'
import { randomMap } from '../kit/random.ts'
import { CELL, mapLayout, renderMap, type Audience } from '../kit/render.ts'
import { STAMPS, stampsFor, type Stamp } from '../kit/stamps.ts'
import { downloadBlob, fileSlug, svgToPng } from './exportMap'
import { drawArea, paintTile } from './grid'
import { BRUSHES, MAP_KIND_LABEL } from './labels'
import { settledSize, sizeWithin } from './size'

// The map editor: paint the ground, draw rooms, place stamps and words, mark what is secret, and see
// the keeper's or the players' copy. The same component serves the free public page and the app.

type Tool =
  | { k: 'select' }
  | { k: 'room' }
  | { k: 'ground'; c: MapDoc['ground'][number] }
  | { k: 'stamp'; t: string }
  | { k: 'label' }
  | { k: 'secret' }
  | { k: 'erase' }

type Selection = { k: 'item'; i: number } | { k: 'label'; i: number } | null

const stampPreview = (st: Stamp) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${st.size[0] * 100} ${st.size[1] * 100}" width="100%" height="100%" color="#3a2a1a" overflow="visible">${st.body}</svg>`

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}

/** The draft kept from a previous visit (none while prerendering: no localStorage in Node). */
function savedDraft(key: string): MapDoc | null {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(key)
    return raw ? parseMapDoc(JSON.parse(raw)).doc : null
  } catch {
    return null
  }
}

/** Resizes a map, keeping what still fits. */
function resized(doc: MapDoc, cols: number, rows: number): MapDoc {
  return parseMapDoc({ ...doc, cols, rows, ground: doc.ground }).doc
}

/**
 * The map's width or height. Typed digits stay text until the keeper presses Enter or leaves the
 * field (size.ts); the field's arrows, which give a whole size in one go, resize at once.
 */
function SizeField({ label, value, min, max, onResize }: { label: string; value: number; min: number; max: number; onResize: (size: number) => void }) {
  const [text, setText] = useState(String(value))
  // The map changed from elsewhere (undo, another map, a resize): the field shows its size again.
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    setText(String(value))
  }
  // A key is down while the text changes: the keeper is typing. The arrows of the field aren't keys.
  const typing = useRef(false)
  const settle = () => {
    const size = settledSize(text, min, max, value)
    setText(String(size))
    if (size !== value) onResize(size)
  }
  return (
    <label className="flex flex-col gap-1">
      <span className="eyebrow">{label}</span>
      <Input
        type="number" className="w-20" min={min} max={max} value={text}
        onKeyDown={(e) => {
          if (e.key === 'Enter') settle()
          else typing.current = e.key !== 'ArrowUp' && e.key !== 'ArrowDown'
        }}
        onKeyUp={() => (typing.current = false)}
        onChange={(e) => {
          setText(e.target.value)
          const size = typing.current ? null : sizeWithin(e.target.value, min, max)
          if (size !== null && size !== value) onResize(size)
        }}
        onBlur={() => {
          typing.current = false
          settle()
        }}
      />
    </label>
  )
}

function hitItem(doc: MapDoc, fx: number, fy: number): number {
  for (let i = doc.items.length - 1; i >= 0; i--) {
    const it = doc.items[i]
    const [w, h] = footprint(it)
    if (fx >= it.x && fx < it.x + w && fy >= it.y && fy < it.y + h) return i
  }
  return -1
}

function hitLabel(doc: MapDoc, fx: number, fy: number): number {
  for (let i = doc.labels.length - 1; i >= 0; i--) {
    const l = doc.labels[i]
    const halfWidth = Math.max(1, (l.text.length * 0.17) / 2 + 0.2)
    if (Math.abs(fx - l.x) <= halfWidth && Math.abs(fy - l.y) <= 0.45) return i
  }
  return -1
}

function ToolButton({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn('flex items-center gap-2 border px-2 py-1.5 text-left text-sm hover:text-gold', active ? 'border-gold/70 bg-gold/10 text-gold' : 'border-border text-muted-foreground')}
    >
      {children}
    </button>
  )
}

export interface MapEditorProps {
  lang: Lang
  /** localStorage key of the draft (kept between visits). */
  storageKey: string
  legacyStorageKey?: string
  /** Shown above the map: the app's "describe → map" panel. Gets a setter to load a map. */
  header?: (load: (doc: MapDoc) => void, doc: MapDoc) => ReactNode
}

export function MapEditor({ lang, storageKey, legacyStorageKey, header }: MapEditorProps) {
  const t = useT()
  // The server and the first browser render show the same map; a saved draft replaces it after.
  const [hist, setHist] = useState<{ doc: MapDoc; past: MapDoc[]; future: MapDoc[] }>(() => ({ doc: savedDraft(storageKey) ?? (legacyStorageKey ? savedDraft(legacyStorageKey) : null) ?? randomMap('building', 7, lang), past: [], future: [] }))
  const { doc, past, future } = hist
  const [tool, setTool] = useState<Tool>({ k: 'room' })
  const [step, setStep] = useState(0.25)
  const divisions = 1 / step
  const tile = CELL * step
  const guideId = useId()
  const snap = (value: number) => snapToGrid(value, step)
  const [rot, setRot] = useState<0 | 1 | 2 | 3>(0)
  const [labelText, setLabelText] = useState('')
  const [view, setView] = useState<Audience>('keeper')
  const [sel, setSel] = useState<Selection>(null)
  const [hover, setHover] = useState<{ x: number; y: number; fx: number; fy: number } | null>(null)
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [stampFilter, setStampFilter] = useState('')
  // The gesture in progress, kept in a ref: pointer events can come faster than renders.
  const gesture = useRef<{
    before: MapDoc
    secretOn?: boolean
    grab?: { dx: number; dy: number; target: NonNullable<Selection> }
    room?: { x0: number; y0: number; x1: number; y1: number }
    /** Last painted cell: a fast stroke paints every cell in between. */
    last?: { x: number; y: number }
  } | null>(null)
  const overlay = useRef<SVGSVGElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // The draft, saved on every change.
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(doc))
    } catch {
      /* private mode */
    }
  }, [doc, storageKey])

  /** A live change (a stroke in progress): no history entry yet. */
  const setDoc = useCallback((u: MapDoc | ((d: MapDoc) => MapDoc)) => setHist((h) => ({ ...h, doc: typeof u === 'function' ? u(h.doc) : u })), [])
  /** Ends a gesture: one history entry from the map before it. */
  const commit = useCallback((before: MapDoc) => setHist((h) => (h.doc === before ? h : { ...h, past: [...h.past.slice(-49), before], future: [] })), [])
  /** A change made in one go (a button): history entry + new map. */
  const change = useCallback((next: MapDoc) => setHist((h) => (next === h.doc ? h : { doc: next, past: [...h.past.slice(-49), h.doc], future: [] })), [])
  const undo = useCallback(() => {
    setHist((h) => (h.past.length ? { doc: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.doc, ...h.future] } : h))
    setSel(null)
  }, [])
  const redo = useCallback(() => {
    setHist((h) => (h.future.length ? { doc: h.future[0], past: [...h.past, h.doc], future: h.future.slice(1) } : h))
    setSel(null)
  }, [])
  const load = useCallback(
    (next: MapDoc) => {
      change(next)
      setSel(null)
    },
    [change],
  )
  const titleBefore = useRef<MapDoc | null>(null)

  const svg = useMemo(() => renderMap(doc, { audience: view, lang }), [doc, view, lang])
  const layout = mapLayout(doc)

  // ---------------------------------------------------------------- pointer
  const point = (e: ReactPointerEvent) => {
    const el = overlay.current
    const m = el?.getScreenCTM()
    if (!el || !m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    const fx = (p.x - layout.ox) / CELL
    const fy = (p.y - layout.oy) / CELL
    return { fx, fy, x: Math.floor(fx), y: Math.floor(fy) }
  }

  const brushCell = (p: { fx: number; fy: number }) => {
    const density = tool.k === 'erase' ? 4 : divisions
    return { x: Math.floor(p.fx * density), y: Math.floor(p.fy * density) }
  }

  const paint = (d: MapDoc, x: number, y: number): MapDoc => {
    if (tool.k === 'ground') return paintTile(d, x, y, divisions, tool.c)
    if (tool.k === 'erase') {
      // Use the centre of a fine grid square, so small stamps between cell centres can be erased.
      const fx = (x + 0.5) / 4
      const fy = (y + 0.5) / 4
      const label = hitLabel(d, fx, fy)
      if (label >= 0) return { ...d, labels: d.labels.filter((_, i) => i !== label) }
      const item = hitItem(d, fx, fy)
      if (item >= 0) return { ...d, items: d.items.filter((_, i) => i !== item) }
    }
    return d
  }

  const placement = (fx: number, fy: number, w: number, h: number) => ({
    x: Math.max(0, Math.min(doc.cols - w, snap(fx - w / 2))),
    y: Math.max(0, Math.min(doc.rows - h, snap(fy - h / 2))),
  })

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = point(e)
    if (!p || p.x < 0 || p.y < 0 || p.x >= doc.cols || p.y >= doc.rows) return
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = { before: doc }
    if (tool.k === 'room' || tool.k === 'secret') {
      // A rectangle: a room, or squares the players don't know (on or off, from the first square).
      const { x, y } = brushCell(p)
      const n = doc.resolution ?? 1
      if (tool.k === 'secret') gesture.current.secretOn = doc.secret?.[Math.floor(p.fy * n)]?.[Math.floor(p.fx * n)] !== 'x'
      gesture.current.room = { x0: x, y0: y, x1: x, y1: y }
      setDrag(gesture.current.room)
      return
    }
    if (tool.k === 'stamp') {
      const st = STAMPS[tool.t]
      if (!st || doc.items.length >= MAP_LIMITS.items) return
      const item: MapItem = { t: tool.t, x: 0, y: 0, ...(rot ? { r: rot } : {}) }
      const [w, h] = footprint(item)
      Object.assign(item, placement(p.fx, p.fy, w, h))
      const next = { ...doc, items: [...doc.items, item] }
      setDoc(next)
      setSel({ k: 'item', i: next.items.length - 1 })
      return
    }
    if (tool.k === 'label') {
      const text = labelText.trim().replace(/[<>&"]/g, '').slice(0, MAP_LIMITS.label)
      if (!text) {
        toast(t('Écris d’abord le texte à placer.'))
        return
      }
      if (doc.labels.length >= MAP_LIMITS.labels) return
      const next = { ...doc, labels: [...doc.labels, { text, x: snap(p.fx), y: snap(p.fy) }] }
      setDoc(next)
      setSel({ k: 'label', i: next.labels.length - 1 })
      return
    }
    if (tool.k === 'select') {
      const li = hitLabel(doc, p.fx, p.fy)
      const ii = li < 0 ? hitItem(doc, p.fx, p.fy) : -1
      if (li >= 0) {
        const target = { k: 'label' as const, i: li }
        setSel(target)
        gesture.current.grab = { dx: doc.labels[li].x - p.fx, dy: doc.labels[li].y - p.fy, target }
      } else if (ii >= 0) {
        const target = { k: 'item' as const, i: ii }
        setSel(target)
        gesture.current.grab = { dx: doc.items[ii].x - p.fx, dy: doc.items[ii].y - p.fy, target }
      } else setSel(null)
      return
    }
    const cell = brushCell(p)
    gesture.current.last = cell
    setDoc((d) => paint(d, cell.x, cell.y))
  }

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = point(e)
    if (!p) return
    setHover(p.x >= 0 && p.y >= 0 && p.x < doc.cols && p.y < doc.rows ? p : null)
    const g = gesture.current
    if (!g) return
    if (g.room) {
      const { x, y } = brushCell(p)
      g.room = { ...g.room, x1: Math.max(0, Math.min(doc.cols * divisions - 1, x)), y1: Math.max(0, Math.min(doc.rows * divisions - 1, y)) }
      setDrag(g.room)
      return
    }
    if (g.grab) {
      const { dx, dy, target: sel } = g.grab
      setDoc((d) => {
        if (sel.k === 'item') {
          const it = d.items[sel.i]
          if (!it) return d
          const [w, h] = footprint(it)
          const x = Math.max(0, Math.min(d.cols - w, snap(p.fx + dx)))
          const y = Math.max(0, Math.min(d.rows - h, snap(p.fy + dy)))
          if (x === it.x && y === it.y) return d
          const items = d.items.slice()
          items[sel.i] = { ...it, x, y }
          return { ...d, items }
        }
        const l = d.labels[sel.i]
        if (!l) return d
        const x = Math.max(0, Math.min(d.cols, snap(p.fx + dx)))
        const y = Math.max(0, Math.min(d.rows, snap(p.fy + dy)))
        if (x === l.x && y === l.y) return d
        const labels = d.labels.slice()
        labels[sel.i] = { ...l, x, y }
        return { ...d, labels }
      })
      return
    }
    if ((tool.k === 'ground' || tool.k === 'erase') && g.last) {
      const to = brushCell(p)
      const from = g.last
      if (from.x === to.x && from.y === to.y) return
      const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
      const cells = Array.from({ length: steps }, (_, i) => ({ x: Math.round(from.x + ((to.x - from.x) * (i + 1)) / steps), y: Math.round(from.y + ((to.y - from.y) * (i + 1)) / steps) }))
      g.last = { x: to.x, y: to.y }
      setDoc((d) => cells.reduce((acc, c) => paint(acc, c.x, c.y), d))
    }
  }

  const onUp = () => {
    const g = gesture.current
    gesture.current = null
    if (!g) return
    if (g.room) {
      const { x0, y0, x1, y1 } = g.room
      setDrag(null)
      const mark = tool.k === 'secret' ? (g.secretOn ? 'x' : '.') : undefined
      setDoc(d => drawArea(d, x0, y0, x1, y1, divisions, mark))
    }
    commit(g.before)
  }

  // ---------------------------------------------------------------- selection edits
  const selItem = sel?.k === 'item' ? doc.items[sel.i] : undefined
  const selLabel = sel?.k === 'label' ? doc.labels[sel.i] : undefined
  const editItem = (patch: Partial<MapItem> | null) => {
    if (sel?.k !== 'item' || !selItem) return
    const items = doc.items.slice()
    if (patch === null) {
      items.splice(sel.i, 1)
      setSel(null)
    } else {
      const next = { ...selItem, ...patch }
      if (next.r === 0) delete next.r
      if (next.s === 1) delete next.s
      if (!next.secret) delete next.secret
      const [w, h] = footprint(next)
      next.x = Math.max(0, Math.min(doc.cols - w, next.x))
      next.y = Math.max(0, Math.min(doc.rows - h, next.y))
      items[sel.i] = next
    }
    change({ ...doc, items })
  }
  const editLabel = (patch: Partial<MapDoc['labels'][number]> | null) => {
    if (sel?.k !== 'label' || !selLabel) return
    const labels = doc.labels.slice()
    if (patch === null) {
      labels.splice(sel.i, 1)
      setSel(null)
    } else {
      const next = { ...selLabel, ...patch }
      if (!next.secret) delete next.secret
      labels[sel.i] = next
    }
    change({ ...doc, labels })
  }

  // Keep arrow keys local to the canvas so they can still scroll the page elsewhere.
  const nudge = (key: string) => {
    const selected = selItem ?? selLabel
    if (!selected || !Object.hasOwn(arrows, key) || gesture.current) return false
    const [dx, dy] = arrows[key]
    const [w, h] = selItem ? footprint(selItem) : [0, 0]
    const x = Math.max(0, Math.min(doc.cols - w, selected.x + dx * step))
    const y = Math.max(0, Math.min(doc.rows - h, selected.y + dy * step))
    if (selected.x !== x || selected.y !== y) {
      if (selItem) editItem({ x, y })
      else editLabel({ x, y })
    }
    return true
  }

  // Keyboard: undo/redo, rotate, delete, Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if (e.key === 'r' || e.key === 'R') {
        if (tool.k === 'stamp') setRot((r) => ((r + 1) % 4) as 0 | 1 | 2 | 3)
        else if (selItem) editItem({ r: (((selItem.r ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault()
        if (sel.k === 'item') editItem(null)
        else editLabel(null)
      } else if (e.key === 'Escape') {
        setSel(null)
        setTool({ k: 'select' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---------------------------------------------------------------- export
  const name = fileSlug(doc.title, t('plan'))
  const suffix = view === 'players' ? `-${t('joueurs')}` : ''
  function download(blob: Blob, file: string) {
    downloadBlob(blob, file)
    publicAction('download')
  }
  const exportSvg = () => download(new Blob([svg], { type: 'image/svg+xml' }), `${name}${suffix}.svg`)
  const exportPng = async () => {
    try {
      download(await svgToPng(svg, 2), `${name}${suffix}.png`)
    } catch {
      toast.error(t('L’image n’a pas pu être créée dans ce navigateur. Télécharge le SVG.'))
    }
  }
  const exportJson = () => download(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' }), `${name}.grimoire-map.json`)
  const importJson = async (file: File) => {
    try {
      const { doc: next, problems } = parseMapDoc(JSON.parse(await file.text()))
      load(next)
      if (problems.length) toast(t('Plan ouvert, avec des corrections : {problems}', { problems: problems.join(' · ') }))
    } catch {
      toast.error(t('Ce fichier n’est pas un plan Grimoire.'))
    }
  }

  const hint = (k: Tool['k']) =>
    ({
      select: t('Déplace un objet ou un texte à la souris ou avec les flèches du clavier.'),
      room: doc.kind === 'underground' ? t('Fais glisser pour creuser une salle.') : t('Fais glisser pour tracer une pièce : les murs se placent tout seuls.'),
      ground: t('Clique ou fais glisser pour peindre le sol. Portes et fenêtres se posent dans un mur.'),
      stamp: t('Clique sur le plan pour poser l’objet. R le tourne.'),
      label: t('Écris le texte à gauche, puis clique sur le plan pour le poser.'),
      secret: t('Encadre les cases que les joueurs ne connaissent pas (encadre-les à nouveau pour les rendre visibles).'),
      erase: t('Clique ou fais glisser pour effacer objets et textes.'),
    })[k]

  const stamps = stampsFor(doc.kind).filter((s) => !stampFilter || s.label[lang].toLowerCase().includes(stampFilter.toLowerCase()))
  const own = stamps.filter((s) => s.kinds.includes(doc.kind))
  const others = stamps.filter((s) => !s.kinds.includes(doc.kind))
  const brushes = BRUSHES.filter((b) => !b.kinds || b.kinds.includes(doc.kind))

  // Overlay shapes: hover cell, ghost stamp, room rectangle, selection.
  const ghost = (() => {
    if (!hover) return null
    if (tool.k === 'stamp' && STAMPS[tool.t]) {
      const item: MapItem = { t: tool.t, x: 0, y: 0, ...(rot ? { r: rot } : {}) }
      const [w, h] = footprint(item)
      const { x, y } = placement(hover.fx, hover.fy, w, h)
      return <rect x={layout.ox + x * CELL} y={layout.oy + y * CELL} width={w * CELL} height={h * CELL} fill="#c9a24a" fillOpacity={0.18} stroke="#c9a24a" strokeWidth={2} strokeDasharray="6 4" />
    }
    if (tool.k === 'label') {
      return <circle cx={layout.ox + snap(hover.fx) * CELL} cy={layout.oy + snap(hover.fy) * CELL} r={5} fill="#c9a24a" stroke="#30241e" />
    }
    if (tool.k === 'erase') {
      const cell = brushCell(hover)
      return <rect x={layout.ox + cell.x * CELL / 4} y={layout.oy + cell.y * CELL / 4} width={CELL / 4} height={CELL / 4} fill="none" stroke="#9a3020" strokeWidth={2} />
    }
    if (tool.k === 'ground' || tool.k === 'secret' || tool.k === 'room') {
      const { x, y } = brushCell(hover)
      return <rect x={layout.ox + x * tile} y={layout.oy + y * tile} width={tile} height={tile} fill="none" stroke="#c9a24a" strokeWidth={2} />
    }
    return null
  })()
  const selection = (() => {
    if (selItem) {
      const [w, h] = footprint(selItem)
      return <rect x={layout.ox + selItem.x * CELL - 3} y={layout.oy + selItem.y * CELL - 3} width={w * CELL + 6} height={h * CELL + 6} fill="none" stroke="#c9a24a" strokeWidth={3} />
    }
    if (selLabel) {
      const hw = Math.max(1, (selLabel.text.length * 0.17) / 2 + 0.2)
      return <rect x={layout.ox + (selLabel.x - hw) * CELL} y={layout.oy + (selLabel.y - 0.45) * CELL} width={hw * 2 * CELL} height={0.9 * CELL} fill="none" stroke="#c9a24a" strokeWidth={3} />
    }
    return null
  })()

  return (
    <div className="flex flex-col gap-4" data-testid="map-editor">
      {header?.(load, doc)}

      {/* Map settings */}
      <div className="flex flex-wrap items-end gap-3 border border-border bg-card p-3 print:hidden">
        <label className="flex min-w-48 flex-1 flex-col gap-1">
          <span className="eyebrow">{t('Titre')}</span>
          <Input value={doc.title} maxLength={MAP_LIMITS.title} onFocus={() => (titleBefore.current = doc)}
            onChange={(e) => setDoc({ ...doc, title: e.target.value.replace(/[<>&"]/g, '') })}
            onBlur={() => titleBefore.current && commit(titleBefore.current)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="eyebrow">{t('Type de lieu')}</span>
          <NativeSelect value={doc.kind} onChange={(e) => change({ ...doc, kind: e.target.value as MapKind })} aria-label={t('Type de lieu')}>
            {MAP_KINDS.map((k) => (
              <NativeSelectOption key={k} value={k}>{t(MAP_KIND_LABEL[k])}</NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <SizeField label={t('Largeur')} value={doc.cols} min={MAP_LIMITS.minCols} max={MAP_LIMITS.maxCols} onResize={(cols) => change(resized(doc, cols, doc.rows))} />
        <SizeField label={t('Hauteur')} value={doc.rows} min={MAP_LIMITS.minRows} max={MAP_LIMITS.maxRows} onResize={(rows) => change(resized(doc, doc.cols, rows))} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => load(randomMap(doc.kind, Math.floor(Math.random() * 1e9), lang))}>
            <Shuffle /> {t('Plan au hasard')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => load(emptyMap(doc.kind, doc.cols, doc.rows, doc.title))}>
            {t('Page blanche')}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
        {/* Tools */}
        <aside className="flex flex-col gap-4 print:hidden" aria-label={t('Outils')}>
          <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-2">
            <ToolButton active={tool.k === 'select'} onClick={() => setTool({ k: 'select' })}><MousePointer2 className="size-4" /> {t('Choisir')}</ToolButton>
            <ToolButton active={tool.k === 'room'} onClick={() => setTool({ k: 'room' })}><Square className="size-4" /> {doc.kind === 'underground' ? t('Salle') : t('Pièce')}</ToolButton>
            <ToolButton active={tool.k === 'label'} onClick={() => setTool({ k: 'label' })}><Type className="size-4" /> {t('Texte')}</ToolButton>
            <ToolButton active={tool.k === 'secret'} onClick={() => setTool({ k: 'secret' })}><Lock className="size-4" /> {t('Secret')}</ToolButton>
            <ToolButton active={tool.k === 'erase'} onClick={() => setTool({ k: 'erase' })}><Eraser className="size-4" /> {t('Gomme')}</ToolButton>
          </div>
          {tool.k === 'label' && (
            <Input placeholder={t('Texte à placer')} value={labelText} maxLength={MAP_LIMITS.label} onChange={(e) => setLabelText(e.target.value)} aria-label={t('Texte à placer')} />
          )}

          <section className="flex flex-col gap-1.5">
            <h3 className="eyebrow">{t('Sol')}</h3>
            <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-2" role="group" aria-label={t('Sol')}>
              {brushes.map((b) => (
                <ToolButton key={b.label} active={tool.k === 'ground' && tool.c === b.c} onClick={() => setTool({ k: 'ground', c: b.c })}>
                  <span className="size-4 shrink-0 border border-border" style={{ background: b.swatch }} aria-hidden="true" /> {t(b.label)}
                </ToolButton>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="eyebrow">{t('Objets')}</h3>
              {tool.k === 'stamp' && (
                <Button variant="ghost" size="xs" onClick={() => setRot((r) => ((r + 1) % 4) as 0 | 1 | 2 | 3)} title={t('Tourner (R)')}>
                  <RotateCw /> {rot * 90}°
                </Button>
              )}
            </div>
            <Input placeholder={t('Chercher un objet')} value={stampFilter} onChange={(e) => setStampFilter(e.target.value)} aria-label={t('Chercher un objet')} />
            <div className="grid max-h-[26rem] grid-cols-6 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-8 lg:grid-cols-3" role="group" aria-label={t('Objets')}>
              {[...own, ...others].map((st, i) => (
                <button
                  key={st.id}
                  type="button"
                  title={st.label[lang]}
                  aria-label={st.label[lang]}
                  aria-pressed={tool.k === 'stamp' && tool.t === st.id}
                  onClick={() => setTool({ k: 'stamp', t: st.id })}
                  className={cn(
                    'flex aspect-square flex-col items-center justify-center gap-1 border bg-[#efe2c2] p-1.5 hover:border-gold/70',
                    tool.k === 'stamp' && tool.t === st.id ? 'border-gold ring-1 ring-gold' : 'border-border',
                    i === own.length && 'col-start-1',
                  )}
                >
                  <span className="block size-full" dangerouslySetInnerHTML={{ __html: stampPreview(st) }} />
                </button>
              ))}
            </div>
          </section>
        </aside>

        {/* The map (first on a phone, the tools under it) */}
        <div className="order-first flex min-w-0 flex-col gap-3 lg:order-none">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button variant="outline" size="sm" onClick={undo} disabled={!past.length} title={t('Annuler (Ctrl+Z)')}><Undo2 /> {t('Annuler')}</Button>
            <Button variant="outline" size="sm" onClick={redo} disabled={!future.length} title={t('Rétablir')}><Redo2 /> {t('Rétablir')}</Button>
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="group" aria-label={t('Pas de la grille')}>
              {t('Grille')}
              <div className="flex border border-border">
                {([[1, '1', t('Case entière')], [0.5, '½', t('Demi-case')], [0.25, '¼', t('Quart de case')]] as const).map(([value, symbol, label]) => (
                  <button key={value} type="button" aria-pressed={step === value} aria-label={label} title={label}
                    className={cn('min-w-9 px-2 py-1 text-base hover:text-gold', step === value && 'bg-gold/15 text-gold')}
                    onClick={() => setStep(value)}>{symbol}</button>
                ))}
              </div>
            </div>
            <span className="flex-1" />
            <div className="flex border border-border" role="group" aria-label={t('Version')}>
              <button type="button" aria-pressed={view === 'keeper'} onClick={() => setView('keeper')} className={cn('flex items-center gap-1.5 px-3 py-1 text-sm', view === 'keeper' ? 'bg-gold/15 text-gold' : 'text-muted-foreground')}>
                <Eye className="size-4" /> {t('Gardien')}
              </button>
              <button type="button" aria-pressed={view === 'players'} onClick={() => setView('players')} className={cn('flex items-center gap-1.5 px-3 py-1 text-sm', view === 'players' ? 'bg-gold/15 text-gold' : 'text-muted-foreground')}>
                <EyeOff className="size-4" /> {t('Joueurs')}
              </button>
            </div>
          </div>

          {/* Selection */}
          <div className={cn('flex min-h-11 flex-wrap items-center gap-2 border bg-card px-3 py-1.5 text-sm print:hidden', selItem || selLabel ? 'border-gold/50' : 'border-border')} data-testid="map-selection">
              {!selItem && !selLabel && <span className="text-muted-foreground">{hint(tool.k)}</span>}
              {selItem && (
                <>
                  <span className="font-heading text-base">{STAMPS[selItem.t]?.label[lang]}</span>
                  <Button variant="ghost" size="xs" onClick={() => editItem({ r: (((selItem.r ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 })}><RotateCw /> {t('Tourner')}</Button>
                  <Button variant="ghost" size="xs" onClick={() => editItem({ s: Math.max(0.5, (selItem.s ?? 1) - 0.25) })} aria-label={t('Plus petit')}><Minus /></Button>
                  <span className="font-mono">×{selItem.s ?? 1}</span>
                  <Button variant="ghost" size="xs" onClick={() => editItem({ s: Math.min(MAP_LIMITS.maxScale, (selItem.s ?? 1) + 0.25) })} aria-label={t('Plus grand')}><Plus /></Button>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!selItem.secret} onChange={(e) => editItem({ secret: e.target.checked })} /> {t('Secret')}</label>
                  <Button variant="ghost" size="xs" onClick={() => editItem(null)}><Trash2 /> {t('Supprimer')}</Button>
                </>
              )}
              {selLabel && (
                <>
                  <Input className="h-7 w-56" value={selLabel.text} maxLength={MAP_LIMITS.label} onChange={(e) => editLabel({ text: e.target.value.replace(/[<>&"]/g, '') })} aria-label={t('Texte')} />
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!selLabel.secret} onChange={(e) => editLabel({ secret: e.target.checked })} /> {t('Secret')}</label>
                  <Button variant="ghost" size="xs" onClick={() => editLabel(null)}><Trash2 /> {t('Supprimer')}</Button>
                </>
              )}
          </div>

          {/* Printing keeps the drawing alone (src/tools/print.css). */}
          <div className="relative overflow-hidden border border-border select-none print:border-0 [&>div>svg]:block [&>div>svg]:h-auto [&>div>svg]:w-full">
            <div className="map-print" dangerouslySetInnerHTML={{ __html: svg }} data-testid="map-drawing" />
            <svg
              ref={overlay}
              tabIndex={0}
              onKeyDown={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.altKey && nudge(e.key)) e.preventDefault()
              }}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className={cn('absolute inset-0 size-full touch-none print:hidden', tool.k === 'select' ? 'cursor-default' : 'cursor-crosshair')}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setHover(null)}
              data-testid="map-canvas"
              role="application"
              aria-label={t('Plan à dessiner')}
            >
              {hover && view === 'keeper' && tool.k !== 'erase' && (
                <g pointerEvents="none" aria-hidden="true">
                  <defs>
                    <pattern id={guideId} patternUnits="userSpaceOnUse" x={layout.ox - 3} y={layout.oy - 3} width={CELL * step} height={CELL * step}>
                      <circle cx="3" cy="3" r="2" fill="#30241e" stroke="#fff4d6" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect x={layout.ox + Math.max(0, hover.x - 3) * CELL} y={layout.oy + Math.max(0, hover.y - 3) * CELL}
                    width={(Math.min(doc.cols, hover.x + 4) - Math.max(0, hover.x - 3)) * CELL}
                    height={(Math.min(doc.rows, hover.y + 4) - Math.max(0, hover.y - 3)) * CELL}
                    fill={`url(#${guideId})`} opacity=".65" />
                </g>
              )}
              {drag && (
                <rect
                  x={layout.ox + Math.min(drag.x0, drag.x1) * tile}
                  y={layout.oy + Math.min(drag.y0, drag.y1) * tile}
                  width={(Math.abs(drag.x1 - drag.x0) + 1) * tile}
                  height={(Math.abs(drag.y1 - drag.y0) + 1) * tile}
                  fill="#c9a24a"
                  fillOpacity={0.15}
                  stroke="#c9a24a"
                  strokeWidth={3}
                  strokeDasharray="8 5"
                />
              )}
              {ghost}
              {selection}
            </svg>
          </div>

          <div className="flex flex-wrap gap-2 print:hidden">
            <Button size="sm" onClick={exportPng}><ImageIcon /> {t('Image (PNG)')}</Button>
            <Button variant="outline" size="sm" onClick={exportSvg}><Download /> {t('Dessin (SVG)')}</Button>
            <Button variant="outline" size="sm" onClick={() => { publicAction('print'); window.print() }}><Printer /> {t('Imprimer')}</Button>
            <span className="flex-1" />
            <Button variant="ghost" size="sm" onClick={exportJson}><FileJson /> {t('Enregistrer le plan')}</Button>
            <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}><Upload /> {t('Ouvrir un plan')}</Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void importJson(file)
                e.target.value = ''
              }}
            />
          </div>
          <p className="text-sm text-muted-foreground print:hidden">
            {view === 'keeper'
              ? t('Version du gardien : les éléments secrets sont en rouge. Passe en version « Joueurs » pour le plan à leur montrer.')
              : t('Version des joueurs : sans rien de secret. C’est celle-ci qu’on télécharge pour la leur montrer.')}
          </p>
        </div>
      </div>
    </div>
  )
}
