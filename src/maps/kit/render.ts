// Draws a MapDoc as one SVG file: aged paper, ink walls, washes for water and grass, the stamps, the
// labels, a title, a compass rose and a scale bar. Pure string building (it runs in the browser, in
// Node for the prerender and the tests, and in the Edge Functions). The output passes sanitizeSvg
// (supabase/functions/_shared/svg-safe.ts): a test checks it for every stamp and generated map.
import { CELL_METRES, footprint, groundAt, isSecretCell, playersMap, terrainGrid, WALLISH, type MapDoc } from './model.ts'
import { STAMPS } from './stamps.ts'

export type Audience = 'keeper' | 'players'

export interface RenderOptions {
  audience?: Audience
  lang?: 'fr' | 'en'
}

/** Units per cell (stamps are drawn at 100 per cell and scaled down). */
export const CELL = 40

const PAPER = '#efe2c2'
const EDGE = '#cdb27c'
const INK = '#30241e'
const RED = '#9a3020'
const FLOOR = '#f7eed7'
const WATER = '#79aaa7'
const WATER_INK = '#3f5a5c'
const GRASS = '#b4bc85'
const ROAD = '#e7d4a9'
const DIRT = '#dcc69a'
const PAVING = '#e6dcc0'

const f = (v: number) => String(Math.round(v * 10) / 10)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Deterministic noise in [0, 1) for integer coordinates. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const TEXT = {
  fr: { keeper: 'Version du gardien : ce qui est en rouge est secret', cell: (m: string) => `1 case = ${m} m`, n: 'N' },
  en: { keeper: 'Keeper’s copy: what is in red is secret', cell: (m: string) => `1 square = ${m} m`, n: 'N' },
}

const metres = (m: number, lang: 'fr' | 'en') => (lang === 'fr' ? String(m).replace('.', ',') : String(m))

type Grid = ReturnType<typeof terrainGrid>

/** Runs of cells matching `test`, as one path of rectangles. */
function runs(doc: Grid, unit: number, ox: number, oy: number, test: (c: string, x: number, y: number) => boolean): string {
  let d = ''
  for (let y = 0; y < doc.rows; y++) {
    let start = -1
    for (let x = 0; x <= doc.cols; x++) {
      const on = x < doc.cols && test(groundAt(doc, x, y), x, y)
      if (on && start < 0) start = x
      if (!on && start >= 0) {
        d += `M${f(ox + start * unit)} ${f(oy + y * unit)}h${f((x - start) * unit)}v${unit}h${f(-(x - start) * unit)}z`
        start = -1
      }
    }
  }
  return d
}

/** Cell edges between a cell that passes `inside` and one that doesn't, as segments. */
function edges(doc: Grid, inside: (x: number, y: number) => boolean, vertex: (x: number, y: number) => [number, number]): string {
  let d = ''
  const seg = (x1: number, y1: number, x2: number, y2: number) => {
    const [a, b] = vertex(x1, y1)
    const [c, e] = vertex(x2, y2)
    d += `M${f(a)} ${f(b)}L${f(c)} ${f(e)}`
  }
  for (let y = 0; y < doc.rows; y++) {
    for (let x = 0; x < doc.cols; x++) {
      if (!inside(x, y)) continue
      if (!inside(x, y - 1)) seg(x, y, x + 1, y)
      if (!inside(x, y + 1)) seg(x, y + 1, x + 1, y + 1)
      if (!inside(x - 1, y)) seg(x, y, x, y + 1)
      if (!inside(x + 1, y)) seg(x + 1, y, x + 1, y + 1)
    }
  }
  return d
}

/** Trace exposed banks clockwise, rounding each corner between edge midpoints.
 * Keep diagonally touching ponds separate by taking the right turn at a fork. */
function shoreline(doc: Grid, vertex: (x: number, y: number) => [number, number]) {
  const stride = doc.cols + 1
  const steps = [1, stride, -1, -stride]
  const banks = new Set<number>()
  for (let y = 0; y < doc.rows; y++) {
    for (let x = 0; x < doc.cols; x++) {
      if (groundAt(doc, x, y) !== '~') continue
      const v = y * stride + x
      if (groundAt(doc, x, y - 1) !== '~') banks.add(v * 4)
      if (groundAt(doc, x + 1, y) !== '~') banks.add((v + 1) * 4 + 1)
      if (groundAt(doc, x, y + 1) !== '~') banks.add((v + stride + 1) * 4 + 2)
      if (groundAt(doc, x - 1, y) !== '~') banks.add((v + stride) * 4 + 3)
    }
  }
  const point = (v: number) => vertex(v % stride, Math.floor(v / stride))
  const middle = (a: number, b: number) => {
    const [x, y] = point(a)
    const [u, v] = point(b)
    return `${f((x + u) / 2)} ${f((y + v) / 2)}`
  }
  let d = ''
  for (const start of banks) {
    let v = Math.floor(start / 4)
    let dir = start % 4
    d += `M${middle(v, v + steps[dir])}`
    do {
      banks.delete(v * 4 + dir)
      v += steps[dir]
      dir = [1, 0, 3].map(turn => (dir + turn) % 4).find(next => banks.has(v * 4 + next) || v * 4 + next === start)!
      const [x, y] = point(v)
      d += `Q${f(x)} ${f(y)} ${middle(v, v + steps[dir])}`
    } while (v * 4 + dir !== start)
    d += 'Z'
  }
  return d
}

/** A refined door or wall still represents a single symbol. Visit intact aligned
 * blocks at their original size, descending to smaller tiles only where edited. */
function wallBlocks(grid: Grid, resolution: number) {
  const groups = new Map<number, [number, number][]>()
  const widths = new Uint8Array(grid.cols * grid.rows)
  const visit = (x: number, y: number, size: number) => {
    const c = grid.ground[y][x]
    if (size > 1) {
      const row = c.repeat(size)
      for (let j = y; j < y + size; j++) {
        if (grid.ground[j].slice(x, x + size) === row) continue
        const half = size / 2
        visit(x, y, half)
        visit(x + half, y, half)
        visit(x, y + half, half)
        visit(x + half, y + half, half)
        return
      }
    }
    if (!WALLISH.has(c)) return
    if (!groups.has(size)) groups.set(size, [])
    groups.get(size)!.push([x, y])
    for (let j = y; j < y + size; j++) widths.fill(size, j * grid.cols + x, j * grid.cols + x + size)
  }
  for (let y = 0; y < grid.rows; y += resolution) {
    for (let x = 0; x < grid.cols; x += resolution) visit(x, y, resolution)
  }
  return { groups, widths }
}

/** Where the grid sits in the drawing: the editor lays its pointer layer over it. */
export function mapLayout(doc: Pick<MapDoc, 'cols' | 'rows' | 'title'>) {
  const side = 44
  const top = doc.title ? 96 : 44
  const bottom = 76
  return { side, top, bottom, ox: side, oy: top, width: doc.cols * CELL + side * 2, height: doc.rows * CELL + top + bottom }
}

export function renderMap(input: MapDoc, opts: RenderOptions = {}): string {
  const audience = opts.audience ?? 'keeper'
  const lang = opts.lang ?? 'fr'
  const doc = audience === 'players' ? playersMap(input) : input
  const words = TEXT[lang]
  const seed = [...doc.title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, doc.cols * 97 + doc.rows)

  const { side, top, bottom, ox, oy, width: W, height: H } = mapLayout(doc)
  const gw = doc.cols * CELL
  const gh = doc.rows * CELL
  const grid = terrainGrid(doc)
  const resolution = doc.resolution ?? 1
  const unit = CELL / resolution
  const { groups: blocks, widths } = wallBlocks(grid, resolution)
  const at = (x: number, y: number) => groundAt(grid, x, y)
  const under = doc.kind === 'underground'

  // What is open ground: floor, doors and terrain; underground, nothing and rock are both rock.
  const isOpen = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= grid.cols || y >= grid.rows) return false
    const c = at(x, y)
    if (under) return c !== '#' && c !== ' ' && c !== 'w'
    return c !== ' ' && c !== '#'
  }
  // Hand-drawn wobble of cell corners underground (shared by neighbours, so outlines stay joined).
  const wobble = (x: number, y: number): [number, number] => [ox + x * unit + (hash(x, y, seed) - 0.5) * (12 / resolution), oy + y * unit + (hash(y, x, seed + 7) - 0.5) * (12 / resolution)]

  const out: string[] = []
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`)
  if (doc.title) out.push(`<title>${esc(doc.title)}</title>`)

  // ---------------------------------------------------------------- defs
  const used = [...new Set(doc.items.map((i) => i.t))].filter((t) => STAMPS[t])
  out.push('<defs>')
  out.push(
    `<radialGradient id="vignette" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="${EDGE}" stop-opacity="0"/><stop offset="100%" stop-color="${EDGE}" stop-opacity=".75"/></radialGradient>`,
    `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${Math.abs(seed % 97)}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .3  0 0 0 0 .2  0 0 0 0 .1  0 0 0 -1.6 .9"/></filter>`,
    `<pattern id="p-grid" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><path d="M0 0H${CELL}M0 0V${CELL}" fill="none" stroke="${INK}" stroke-width=".6" opacity=".22"/></pattern>`,
    `<pattern id="p-water" width="98" height="70" patternUnits="userSpaceOnUse"><path d="M4 13q10 -4 23 0t21 0M28 19h12M54 46q7 -3 20 0t18 0M43 54h24M16 62h9M71 24h15" stroke="#fff4d6" stroke-width="2" fill="none" opacity=".7"/><path d="M9 35h21M37 30h6M62 7h15M73 58h9" stroke="${WATER_INK}" opacity=".6"/></pattern>`,
    `<pattern id="p-grass" width="146" height="131" patternUnits="userSpaceOnUse"><path d="M14 24l-4 -5m6 5l1 -8m1 8l5 -4M80 82l-3 -5m6 5l4 -8M105 11l2 -6m1 6l4 -4M30 96l-2 -5m5 5l2 -6M116 55l3 -4M60 42l-3 -4" stroke="#4c6037" stroke-width="1.5" opacity=".65"/></pattern>`,
    `<pattern id="boards" width="104" height="48" patternUnits="userSpaceOnUse"><path d="M0 1H104M0 13H104M0 25H104M0 37H104M15 1v12M72 13v12M40 25v12M92 37v11" stroke="#926535" opacity=".25"/><path d="M6 7h50M38 31h52" stroke="#b48e59" opacity=".15"/></pattern>`,
    `<filter id="wash" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="4" seed="${Math.abs(seed % 97)}"/><feColorMatrix type="matrix" values="0 0 0 0 .18 0 0 0 0 .23 0 0 0 0 .12 0 0 0 1.7 -.72"/></filter>`,
    `<pattern id="p-cobble" width="${CELL / 4}" height="${CELL / 4}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><rect x="1" y="1" width="${CELL / 4 - 2}" height="${CELL / 4 - 2}" rx="2" fill="none" stroke="${INK}" stroke-width=".5" opacity=".45"/></pattern>`,
    `<pattern id="p-paving" width="${CELL / 2}" height="${CELL / 2}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><path d="M0 0H${CELL / 2}M0 0V${CELL / 2}" fill="none" stroke="${INK}" stroke-width=".6" opacity=".35"/></pattern>`,
    `<pattern id="p-dirt" width="${CELL / 2}" height="${CELL / 2}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><circle cx="4" cy="6" r=".9" fill="${INK}" opacity=".45"/><circle cx="14" cy="15" r=".7" fill="${INK}" opacity=".45"/></pattern>`,
  )
  for (const id of used) {
    const st = STAMPS[id]
    out.push(`<symbol id="st-${id}" viewBox="0 0 ${st.size[0] * 100} ${st.size[1] * 100}" overflow="visible">${st.body}</symbol>`)
  }
  out.push('</defs>')

  // ---------------------------------------------------------------- paper
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${PAPER}"/>`)
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${PAPER}" filter="url(#grain)" opacity=".55"/>`)

  // ---------------------------------------------------------------- ground
  const fill = (d: string, attrs: string) => d && out.push(`<path d="${d}" ${attrs}/>`)
  // Combine consecutive cave cells so large, open rooms stay compact at quarter scale.
  const caveFloor = () => {
    let d = ''
    const point = (x: number, y: number) => wobble(x, y).map(f).join(' ')
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        if (!isOpen(x, y)) continue
        const start = x
        while (isOpen(x + 1, y)) x++
        d += `M${point(start, y)}`
        for (let k = start + 1; k <= x; k++) if (!isOpen(k - 1, y - 1) || !isOpen(k, y - 1)) d += `L${point(k, y)}`
        d += `L${point(x + 1, y)}L${point(x + 1, y + 1)}`
        for (let k = x; k > start; k--) if (!isOpen(k - 1, y + 1) || !isOpen(k, y + 1)) d += `L${point(k, y + 1)}`
        d += `L${point(start, y + 1)}Z`
      }
    }
    return d
  }
  // A wall stands on the middle of its cell: its quarters facing a floor are floor, the others stay
  // outside (no pale band along the outer walls).
  const wallFloor = () => {
    let d = ''
    const floor = (x: number, y: number) => at(x, y) === '.'
    for (const [size, positions] of blocks) {
      const side = size * unit
      for (const [x, y] of positions) {
        for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const dx = qx ? size : -1
          const dy = qy ? size : -1
          if (floor(x + dx, y) || floor(x, y + dy) || floor(x + dx, y + dy)) d += `M${f(ox + x * unit + qx * side / 2)} ${f(oy + y * unit + qy * side / 2)}h${side / 2}v${side / 2}h${-side / 2}z`
        }
      }
    }
    return d
  }
  // Cut the chambers out of a dark wash of rock.
  if (!under) {
    const floor = runs(grid, unit, ox, oy, (c) => c === '.') + wallFloor()
    fill(floor, `fill="${FLOOR}"`)
    if (doc.kind === 'building') fill(floor, 'fill="url(#boards)"')
  }
  if (under) {
    out.push(`<rect x="${ox}" y="${oy}" width="${gw}" height="${gh}" fill="#716b5b"/>`)
    // The cave wall, and hatching on the rock along it.
    let hatch = ''
    for (let y = -1; y <= grid.rows; y++) {
      for (let x = -1; x <= grid.cols; x++) {
        if (isOpen(x, y)) continue
        let near = false
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) near = isOpen(x + dx, y + dy)
        if (!near) continue
        const a = hash(Math.floor(x / 2), Math.floor(y / 2), seed + 3) * Math.PI
        const cx = ox + (x + 0.5) * unit
        const cy = oy + (y + 0.5) * unit
        const dx = Math.cos(a) * 12 / resolution
        const dy = Math.sin(a) * 12 / resolution
        for (const k of [-10, 0, 10]) {
          const px = cx - Math.sin(a) * k / resolution
          const py = cy + Math.cos(a) * k / resolution
          hatch += `M${f(px - dx)} ${f(py - dy)}L${f(px + dx)} ${f(py + dy)}`
        }
      }
    }
    // Keep the hatching on the rock: clip to the map, behind the open ground.
    out.push(`<clipPath id="inside"><rect x="${ox}" y="${oy}" width="${gw}" height="${gh}"/></clipPath>`)
    out.push(`<path d="${hatch}" fill="none" stroke="#efe0b7" stroke-width="1.6" stroke-linecap="round" opacity=".42" clip-path="url(#inside)"/>`)
    fill(caveFloor(), `fill="${FLOOR}" stroke="${FLOOR}" stroke-width="1.2" stroke-linejoin="round"`)
    const rim = edges(grid, isOpen, wobble)
    fill(rim, `fill="none" stroke="${INK}" stroke-width="${15 / resolution}" stroke-linecap="round" opacity=".21"`)
    fill(rim, `fill="none" stroke="${INK}" stroke-width="${4 / resolution}" stroke-linecap="round"`)
  }
  // Grass runs under the water too: water edges wobble, and the shore shows grass, not paper.
  const grassy = (x: number, y: number) => at(x, y) === '~' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === '"')
  fill(runs(grid, unit, ox, oy, (c, x, y) => c === '"' || grassy(x, y)), `fill="${GRASS}" fill-opacity=".83"`)
  fill(runs(grid, unit, ox, oy, (c) => c === '"'), 'fill="url(#p-grass)"')
  fill(runs(grid, unit, ox, oy, (c) => c === '='), `fill="${ROAD}"`)
  fill(runs(grid, unit, ox, oy, (c) => c === '='), 'fill="url(#p-cobble)"')
  fill(runs(grid, unit, ox, oy, (c) => c === ':'), `fill="${DIRT}" fill-opacity=".75"`)
  fill(runs(grid, unit, ox, oy, (c) => c === ':'), 'fill="url(#p-dirt)"')
  fill(runs(grid, unit, ox, oy, (c) => c === '+'), `fill="${PAVING}"`)
  fill(runs(grid, unit, ox, oy, (c) => c === '+'), 'fill="url(#p-paving)"')
  if (!under) fill(runs(grid, unit, ox, oy, (c) => c === '.'), 'fill="url(#p-grid)"')
  const water = shoreline(grid, wobble)
  const drawWater = () => {
    if (!water) return
    out.push(`<defs><path id="banks" d="${water}"/></defs><use href="#banks" fill="${WATER}" stroke="${WATER_INK}" stroke-width="3"/>`)
    out.push('<clipPath id="river"><use href="#banks"/></clipPath>')
    out.push(`<g clip-path="url(#river)"><rect x="${ox - 6}" y="${oy - 6}" width="${gw + 12}" height="${gh + 12}" fill="url(#p-water)"/><use href="#banks" fill="none" stroke="#fff2c6" stroke-width="12" opacity=".32"/></g>`)
  }
  // Road and path edges.
  const is = (chars: string) => (x: number, y: number) => x >= 0 && y >= 0 && x < grid.cols && y < grid.rows && chars.includes(at(x, y))
  const plain = (x: number, y: number): [number, number] => [ox + x * unit, oy + y * unit]
  fill(edges(grid, is('=+'), plain), `fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" opacity=".7"`)
  fill(edges(grid, is(':'), plain), `fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="4 5" stroke-linecap="round" opacity=".6"`)

  drawWater()
  out.push(`<rect x="${ox}" y="${oy}" width="${gw}" height="${gh}" filter="url(#wash)" opacity="${doc.kind === 'building' ? '.32' : '.75'}"/>`)

  // ---------------------------------------------------------------- walls, doors, windows
  for (const [size, positions] of blocks) {
    const scale = size / resolution
    if (scale !== 1) out.push(`<g transform="scale(${scale})">`)
    let walls = ''
    let thin = ''
    let secretMarks = ''
    for (const [x, y] of positions) {
      const c = at(x, y)
      const cx = (ox + (x + size / 2) * unit) / scale
      const cy = (oy + (y + size / 2) * unit) / scale
      const along = (dx: number, dy: number) => {
        let connected = false
        for (let k = 0; k < size; k++) {
          const nx = x + (dx === 0 ? k : dx < 0 ? -1 : size)
          const ny = y + (dy === 0 ? k : dy < 0 ? -1 : size)
          if (!WALLISH.has(at(nx, ny))) continue
          connected = true
          // Bridge the offset between the two stroke centres on a mixed-size edge.
          const neighbor = widths[ny * grid.cols + nx]
          if (!under && neighbor < size) {
            const offset = ((k + neighbor / 2) / size - 0.5) * CELL
            walls += `M${f(cx + dx * CELL / 2)} ${f(cy + dy * CELL / 2)}${dx ? 'v' : 'h'}${f(offset)}`
            k += neighbor - 1
          }
        }
        return connected
      }
      const n = [along(0, -1), along(1, 0), along(0, 1), along(-1, 0)]
      const doorAcross = n[1] || n[3] || (!n[0] && !n[2] && (isOpen(x, y - 1) || isOpen(x, y + size)))
      const h = CELL / 2
      if (under) {
        if (c === 'd' || c === 's') {
          // A door across a passage: the passage runs where the open neighbours are.
          const across = isOpen(x - 1, y) || isOpen(x + size, y)
          const bar = across ? `M${f(cx - 4)} ${f(cy - h + 4)}h8v${CELL - 8}h-8z` : `M${f(cx - h + 4)} ${f(cy - 4)}v8h${CELL - 8}v-8z`
          if (c === 'd') walls += bar
          else secretMarks += bar
        }
        continue
      }
      if (c === '#' || c === 's') {
        if (!n.some(Boolean)) walls += `M${f(cx - 6)} ${f(cy - 6)}h12v12h-12z`
        else {
          if (n[0]) walls += `M${f(cx)} ${f(cy)}V${f(cy - h)}`
          if (n[1]) walls += `M${f(cx)} ${f(cy)}H${f(cx + h)}`
          if (n[2]) walls += `M${f(cx)} ${f(cy)}V${f(cy + h)}`
          if (n[3]) walls += `M${f(cx)} ${f(cy)}H${f(cx - h)}`
        }
        if (c === 's') secretMarks += doorAcross ? `M${f(cx - h + 3)} ${f(cy - 8)}h${CELL - 6}v16h${-(CELL - 6)}z` : `M${f(cx - 8)} ${f(cy - h + 3)}v${CELL - 6}h16v${-(CELL - 6)}z`
      } else if (c === 'd') {
        const across = doorAcross
        // Jambs, the door leaf open at a right angle, and its swing.
        if (across) {
          walls += `M${f(cx - h)} ${f(cy)}H${f(cx - h + 5)}M${f(cx + h)} ${f(cy)}H${f(cx + h - 5)}`
          thin += `M${f(cx - h + 5)} ${f(cy)}V${f(cy + CELL - 10)}M${f(cx - h + 5)} ${f(cy + CELL - 10)}A${CELL - 10} ${CELL - 10} 0 0 0 ${f(cx + h - 5)} ${f(cy)}`
        } else {
          walls += `M${f(cx)} ${f(cy - h)}V${f(cy - h + 5)}M${f(cx)} ${f(cy + h)}V${f(cy + h - 5)}`
          thin += `M${f(cx)} ${f(cy - h + 5)}H${f(cx + CELL - 10)}M${f(cx + CELL - 10)} ${f(cy - h + 5)}A${CELL - 10} ${CELL - 10} 0 0 1 ${f(cx)} ${f(cy + h - 5)}`
        }
      } else if (c === 'w') {
        const across = doorAcross
        if (across) {
          walls += `M${f(cx - h)} ${f(cy)}H${f(cx - h + 4)}M${f(cx + h)} ${f(cy)}H${f(cx + h - 4)}`
          thin += `M${f(cx - h + 4)} ${f(cy - 4)}H${f(cx + h - 4)}M${f(cx - h + 4)} ${f(cy + 4)}H${f(cx + h - 4)}M${f(cx - h + 4)} ${f(cy - 4)}V${f(cy + 4)}M${f(cx + h - 4)} ${f(cy - 4)}V${f(cy + 4)}`
        } else {
          walls += `M${f(cx)} ${f(cy - h)}V${f(cy - h + 4)}M${f(cx)} ${f(cy + h)}V${f(cy + h - 4)}`
          thin += `M${f(cx - 4)} ${f(cy - h + 4)}V${f(cy + h - 4)}M${f(cx + 4)} ${f(cy - h + 4)}V${f(cy + h - 4)}M${f(cx - 4)} ${f(cy - h + 4)}H${f(cx + 4)}M${f(cx - 4)} ${f(cy + h - 4)}H${f(cx + 4)}`
        }
      }
    }
    if (!under) fill(walls, `transform="translate(5 6)" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="square" opacity=".22"`)
    fill(walls, under ? `fill="#8a6a45" stroke="${INK}" stroke-width="1.6"` : `fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="square" stroke-linejoin="miter"`)
    fill(thin, `fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"`)
    if (secretMarks && audience === 'keeper') fill(secretMarks, `fill="${PAPER}" fill-opacity=".7" stroke="${RED}" stroke-width="1.6" stroke-dasharray="3 3"`)
    if (scale !== 1) out.push('</g>')
  }

  // Secret cells, for the keeper: a red dotted outline around them.
  if (audience === 'keeper' && doc.secret) {
    fill(edges(grid, (x, y) => x >= 0 && y >= 0 && x < grid.cols && y < grid.rows && isSecretCell(doc, x, y), plain), `fill="none" stroke="${RED}" stroke-width="1.6" stroke-dasharray="2 4" stroke-linecap="round"`)
  }

  // ---------------------------------------------------------------- stamps
  const items = [...doc.items].sort((a, b) => Number(!!a.secret) - Number(!!b.secret))
  for (const it of items) {
    const st = STAMPS[it.t]
    if (!st) continue
    const s = it.s ?? 1
    const [fw, fh] = footprint(it)
    const bw = st.size[0] * s * CELL
    const bh = st.size[1] * s * CELL
    const cx = ox + (it.x + fw / 2) * CELL
    const cy = oy + (it.y + fh / 2) * CELL
    const r = (it.r ?? 0) * 90
    const colour = it.secret ? RED : INK
    out.push(
      `<use href="#st-${it.t}" x="${f(-bw / 2)}" y="${f(-bh / 2)}" width="${f(bw)}" height="${f(bh)}" color="${colour}" transform="translate(${f(cx)} ${f(cy)})${r ? ` rotate(${r})` : ''}"/>`,
    )
  }

  out.push(`<rect x="${ox}" y="${oy}" width="${gw}" height="${gh}" filter="url(#grain)" opacity=".32"/>`)

  // ---------------------------------------------------------------- labels
  const labelSize = doc.kind === 'outdoor' ? 26 : 20
  for (const l of doc.labels) {
    out.push(
      `<text x="${f(ox + l.x * CELL)}" y="${f(oy + l.y * CELL)}" font-family="serif" font-style="italic" font-size="${labelSize}" text-anchor="middle" dominant-baseline="middle" fill="${l.secret ? RED : INK}" stroke="${PAPER}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${esc(l.text)}</text>`,
    )
  }

  // ---------------------------------------------------------------- frame, title, compass, scale
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="url(#vignette)"/>`)
  out.push(`<rect x="${ox - 8}" y="${oy - 8}" width="${gw + 16}" height="${gh + 16}" fill="none" stroke="${INK}" stroke-width="2"/>`)
  out.push(`<rect x="${ox - 13}" y="${oy - 13}" width="${gw + 26}" height="${gh + 26}" fill="none" stroke="${INK}" stroke-width=".8"/>`)
  for (const x of [ox - 10.5, ox + gw + 10.5]) {
    for (const y of [oy - 10.5, oy + gh + 10.5]) {
      out.push(`<g transform="translate(${x} ${y}) rotate(45)"><rect x="-7" y="-7" width="14" height="14" fill="${PAPER}" stroke="${INK}" stroke-width="2"/><rect x="-4" y="-4" width="8" height="8" fill="${INK}"/></g>`)
    }
  }
  if (doc.title) {
    const available = W - 40
    const spacing = available / doc.title.length < 14 ? 0 : 2
    const size = Math.max(12, Math.min(38, Math.floor((available / doc.title.length - spacing) / .65)))
    const fit = doc.title.length * 9 > available ? ` textLength="${available}" lengthAdjust="spacingAndGlyphs"` : ''
    out.push(`<text x="${f(W / 2)}" y="46" font-family="serif" font-size="${size}" letter-spacing="${spacing}"${fit} text-anchor="middle" fill="${INK}">${esc(doc.title)}</text>`)
    out.push(`<path d="M${f(W / 2 - 90)} 60H${f(W / 2 - 8)}M${f(W / 2 + 8)} 60H${f(W / 2 + 90)}M${f(W / 2)} 55l5 5l-5 5l-5 -5z" fill="none" stroke="${INK}" stroke-width="1.2"/>`)
  }
  if (audience === 'keeper') {
    out.push(`<text x="${f(W / 2)}" y="${f(top - 22)}" font-family="serif" font-style="italic" font-size="${W < 480 ? 12 : 16}" text-anchor="middle" fill="${RED}">${esc(words.keeper)}</text>`)
  }
  // Compass rose, bottom right.
  const rx = W - side - 30
  const ry = H - bottom / 2 + 4
  out.push(
    `<g transform="translate(${f(rx)} ${f(ry)})"><circle r="15" fill="none" stroke="${INK}" stroke-width="1"/><path d="M0 -22L5 -5L22 0L5 5L0 22L-5 5L-22 0L-5 -5Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/><path d="M0 -22L5 -5L0 0Z M22 0L5 5L0 0Z M0 22L-5 5L0 0Z M-22 0L-5 -5L0 0Z" fill="${INK}"/><text y="-27" font-family="serif" font-size="12" text-anchor="middle" fill="${INK}">${words.n}</text></g>`,
  )
  // Leave room for the compass and caption even on a six-cell map.
  const ticks = Math.min(5, doc.cols - 4)
  const m = CELL_METRES[doc.kind]
  const sx = side
  const sy = H - bottom / 2 - 2
  let bar = ''
  for (let i = 0; i < ticks; i++) bar += `<rect x="${f(sx + i * CELL)}" y="${f(sy)}" width="${CELL}" height="7" fill="${i % 2 ? PAPER : INK}" stroke="${INK}" stroke-width="1"/>`
  out.push(bar)
  out.push(`<text x="${f(sx)}" y="${f(sy + 22)}" font-family="serif" font-size="11" fill="${INK}">0</text>`)
  out.push(`<text x="${f(sx + ticks * CELL)}" y="${f(sy + 22)}" font-family="serif" font-size="11" text-anchor="middle" fill="${INK}">${metres(Math.round(m * ticks * 10) / 10, lang)} m</text>`)
  out.push(`<text x="${f(sx + ticks * CELL + 16)}" y="${f(sy + 7)}" font-family="serif" font-style="italic" font-size="11" fill="${INK}">${esc(words.cell(metres(m, lang)))}</text>`)

  out.push('</svg>')
  return out.join('')
}
