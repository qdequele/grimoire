// The stamps a map is furnished with: drawn from above, ink on paper, 100 units per cell. The ink
// is `currentColor` (the renderer sets it: brown, or red for what only the keeper sees), washes are
// fixed pale colours. A stamp's top edge is its back (a bed's head, a bookcase against the wall):
// rotation turns it. Any stamp can be replaced by another drawing (QuiverAI…) with the same id and
// size, as long as it stays inside its box and passes sanitizeSvg.
import type { MapKind } from './model.ts'

export interface Stamp {
  id: string
  /** Which kinds of map offer it first (the editor's palette, the model's catalogue). */
  kinds: MapKind[]
  /** Width and height in cells, unrotated. */
  size: [number, number]
  label: { fr: string; en: string }
  /** SVG content in a box of 100·w × 100·h units. */
  body: string
}

// ------------------------------------------------------------------ drawing helpers

const f = (v: number) => String(Math.round(v * 10) / 10)

const WOOD = '#cfa96f'
const DARK = '#a07a49'
const STONE = '#c9bea6'
const CLOTH = '#b88a6a'
const LEAF = '#889957'
const PINE = '#526f53'
const WATER = '#a3b7b2'
const METAL = '#a6a395'
const FIRE = '#dc8f3c'
const PALE = '#f6eedb'
const ROOF = '#bd7650'
const SLATE = '#7c8586'

/** Ink lines. */
const ink = (w = 3) => `fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`
/** A see-through wash with a thinner ink outline. */
const tint = (c: string, opacity: number, w = 2) => `fill="${c}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''} stroke="currentColor" stroke-width="${w}" stroke-linejoin="round"`
/** A filled shape with an ink outline. */
const wash = (c: string, w = 3) => `fill="${c}" stroke="currentColor" stroke-width="${w}" stroke-linejoin="round"`

const rect = (x: number, y: number, w: number, h: number, style: string, rx = 0) =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${rx ? ` rx="${f(rx)}"` : ''} ${style}/>`
const circle = (cx: number, cy: number, r: number, style: string) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${style}/>`
const path = (d: string, style: string) => `<path d="${d}" ${style}/>`

/** Small deterministic noise from a number. */
const noise = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

/** A lumpy round outline (tree canopies, bushes): `bumps` arcs bulging out of a circle. */
function blob(cx: number, cy: number, r: number, bumps: number, seed = 1, bulge = 1.22): string {
  const pts: [number, number][] = []
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * Math.PI * 2 + noise(seed + i) * 0.25
    const rr = r * (0.9 + noise(seed * 3 + i) * 0.12)
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr])
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 0; i < bumps; i++) {
    const [x2, y2] = pts[(i + 1) % bumps]
    const a = ((i + 0.5) / bumps) * Math.PI * 2 + noise(seed + i) * 0.12
    d += `Q${f(cx + Math.cos(a) * r * bulge)} ${f(cy + Math.sin(a) * r * bulge)} ${f(x2)} ${f(y2)}`
  }
  return d + 'Z'
}

/** A spiky round outline (a conifer from above). */
function star(cx: number, cy: number, r: number, spikes: number, inner = 0.72): string {
  let d = ''
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2
    const rr = i % 2 ? r * inner : r * (0.92 + noise(i) * 0.1)
    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rr)} ${f(cy + Math.sin(a) * rr)}`
  }
  return d + 'Z'
}

/** An irregular stone. */
function stone(cx: number, cy: number, r: number, seed: number, sides = 7): string {
  let d = ''
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + noise(seed + i) * 0.4
    const rr = r * (0.75 + noise(seed * 7 + i) * 0.35)
    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rr)} ${f(cy + Math.sin(a) * rr)}`
  }
  return d + 'Z'
}

/** Parallel lines across a box, for planks, treads and tiles. */
function lines(x0: number, y0: number, x1: number, y1: number, step: number, horizontal: boolean): string {
  let d = ''
  if (horizontal) for (let y = y0 + step; y < y1 - 0.1; y += step) d += `M${f(x0)} ${f(y)}H${f(x1)}`
  else for (let x = x0 + step; x < x1 - 0.1; x += step) d += `M${f(x)} ${f(y0)}V${f(y1)}`
  return d
}

// ------------------------------------------------------------------ building

const books = (() => {
  let d = ''
  let x = 12
  let i = 0
  while (x < 188) {
    d += `M${f(x)} ${f(12 + noise(i) * 4)}V38`
    x += 6 + Math.round(noise(i + 9) * 4)
    i++
  }
  return d
})()

const BUILDING: Stamp[] = [
  {
    id: 'door', kinds: ['building', 'outdoor'], size: [1, 1], label: { fr: 'Portail', en: 'Gate' },
    // Normally drawn by the ground (`d`); this one is for a door the walls don't draw (a gate, a hatch).
    body: rect(8, 42, 84, 16, wash(PALE, 2)) + path('M8 50A42 42 0 0 1 50 8', ink(2)) + path('M8 50H50', ink(3)),
  },
  {
    id: 'table', kinds: ['building'], size: [2, 1], label: { fr: 'Table', en: 'Table' },
    body: rect(12, 20, 176, 60, wash(WOOD), 4) + path(lines(12, 20, 188, 80, 20, true), ink(1.4)),
  },
  {
    id: 'round-table', kinds: ['building'], size: [2, 2], label: { fr: 'Table ronde et chaises', en: 'Round table and chairs' },
    body:
      [0, 1, 2, 3, 4, 5]
        .map((i) => {
          const a = (i / 6) * Math.PI * 2
          const x = 100 + Math.cos(a) * 74
          const y = 100 + Math.sin(a) * 74
          return `<g transform="rotate(${f((a * 180) / Math.PI + 90)} ${f(x)} ${f(y)})">${rect(x - 15, y - 13, 30, 26, wash(WOOD, 2.5), 4)}${path(`M${f(x - 15)} ${f(y - 13)}H${f(x + 15)}`, ink(5))}</g>`
        })
        .join('') +
      circle(100, 100, 52, wash(WOOD)) +
      circle(100, 100, 40, ink(1.4)),
  },
  {
    id: 'chair', kinds: ['building'], size: [1, 1], label: { fr: 'Chaise', en: 'Chair' },
    body: rect(26, 34, 48, 44, wash(WOOD), 4) + rect(22, 20, 56, 12, wash(DARK), 3),
  },
  {
    id: 'armchair', kinds: ['building'], size: [1, 1], label: { fr: 'Fauteuil', en: 'Armchair' },
    body: rect(12, 14, 76, 74, wash(CLOTH), 14) + rect(28, 32, 44, 46, tint(PALE, 0.35, 2), 7),
  },
  {
    id: 'sofa', kinds: ['building'], size: [2, 1], label: { fr: 'Canapé', en: 'Sofa' },
    body: rect(8, 12, 184, 76, wash(CLOTH), 16) + rect(30, 34, 140, 50, tint(PALE, 0.3, 2), 6) + path('M77 34V84M123 34V84', ink(2)),
  },
  {
    id: 'bed', kinds: ['building'], size: [1, 2], label: { fr: 'Lit', en: 'Bed' },
    body:
      rect(10, 8, 80, 184, wash(DARK), 4) +
      rect(16, 14, 68, 172, wash('#efe4c9', 2), 3) +
      rect(24, 22, 52, 26, wash(PALE, 2), 9) +
      path('M16 70H84V186H16Z', tint(CLOTH, 0.75, 2)) +
      path('M16 84H84', ink(1.5)),
  },
  {
    id: 'double-bed', kinds: ['building'], size: [2, 2], label: { fr: 'Grand lit', en: 'Double bed' },
    body:
      rect(14, 8, 172, 184, wash(DARK), 4) +
      rect(22, 14, 156, 172, wash('#efe4c9', 2), 3) +
      rect(32, 22, 60, 28, wash(PALE, 2), 10) +
      rect(108, 22, 60, 28, wash(PALE, 2), 10) +
      path('M22 72H178V186H22Z', tint(CLOTH, 0.75, 2)) +
      path('M22 86H178', ink(1.5)),
  },
  {
    id: 'bookshelf', kinds: ['building'], size: [2, 1], label: { fr: 'Bibliothèque', en: 'Bookcase' },
    body: rect(6, 8, 188, 34, wash(DARK)) + path(books, ink(2)),
  },
  {
    id: 'desk', kinds: ['building'], size: [2, 1], label: { fr: 'Bureau', en: 'Desk' },
    body:
      rect(10, 10, 180, 56, wash(WOOD), 2) +
      `<rect x="36" y="20" width="34" height="26" transform="rotate(-8 53 33)" ${wash(PALE, 1.5)}/>` +
      path('M42 28H62M42 34H64M42 40H58', `transform="rotate(-8 53 33)" ${ink(1)}`) +
      circle(160, 30, 10, wash('#e7cf86', 2)) +
      rect(82, 72, 36, 22, wash(DARK, 2.5), 4),
  },
  {
    id: 'fireplace', kinds: ['building'], size: [2, 1], label: { fr: 'Cheminée', en: 'Fireplace' },
    body:
      path('M8 6H192V44H150V26H50V44H8Z', wash(STONE)) +
      path('M30 6V44M170 6V44M8 25H50M150 25H192', ink(1.4)) +
      rect(50, 6, 100, 20, 'fill="#5b4732" stroke="currentColor" stroke-width="2"') +
      path('M78 22Q88 4 100 20Q108 6 122 22Q112 16 100 26Q90 16 78 22Z', tint(FIRE, 1, 1.5)) +
      rect(40, 44, 120, 26, tint(STONE, 0.55, 2)),
  },
  {
    id: 'stove', kinds: ['building'], size: [1, 1], label: { fr: 'Cuisinière', en: 'Stove' },
    body: rect(12, 8, 76, 70, wash(METAL), 3) + [30, 70].flatMap((x) => [28, 58].map((y) => circle(x, y, 10, ink(2)))).join('') + path('M12 78H88', ink(4)),
  },
  {
    id: 'counter', kinds: ['building'], size: [2, 1], label: { fr: 'Plan de travail', en: 'Counter' },
    body: rect(4, 8, 192, 44, wash(WOOD), 2) + rect(120, 15, 42, 30, wash(WATER, 2), 7) + circle(141, 12, 3, 'fill="currentColor"'),
  },
  {
    id: 'wardrobe', kinds: ['building'], size: [1, 1], label: { fr: 'Armoire', en: 'Wardrobe' },
    body: rect(8, 8, 84, 50, wash(DARK)) + path('M50 8V58', ink(2)) + circle(44, 48, 2.5, 'fill="currentColor"') + circle(56, 48, 2.5, 'fill="currentColor"'),
  },
  {
    id: 'chest', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Coffre', en: 'Chest' },
    body: rect(18, 28, 64, 44, wash(WOOD), 4) + path('M18 40H82M18 60H82', `stroke="${METAL}" stroke-width="5"`) + rect(44, 44, 12, 12, wash(METAL, 2)),
  },
  {
    id: 'crates', kinds: ['building', 'underground', 'outdoor'], size: [1, 1], label: { fr: 'Caisses', en: 'Crates' },
    body:
      rect(10, 34, 52, 52, wash(WOOD)) +
      path('M10 34L62 86M62 34L10 86', ink(1.6)) +
      `<g transform="rotate(12 66 36)">${rect(44, 12, 44, 44, wash(WOOD))}${path('M44 12L88 56M88 12L44 56', ink(1.6))}</g>`,
  },
  {
    id: 'barrels', kinds: ['building', 'underground', 'outdoor'], size: [1, 1], label: { fr: 'Tonneaux', en: 'Barrels' },
    body: [[32, 34], [68, 38], [46, 70]].map(([x, y]) => circle(x, y, 19, wash(WOOD)) + circle(x, y, 12, ink(1.5)) + circle(x, y, 3, 'fill="currentColor"')).join(''),
  },
  {
    id: 'bathtub', kinds: ['building'], size: [1, 2], label: { fr: 'Baignoire', en: 'Bathtub' },
    body: rect(14, 14, 72, 172, wash('#f2eee2'), 34) + rect(24, 26, 52, 148, tint(WATER, 0.6, 2), 25) + circle(50, 34, 5, wash(METAL, 2)),
  },
  {
    id: 'piano', kinds: ['building'], size: [2, 2], label: { fr: 'Piano à queue', en: 'Grand piano' },
    body:
      path('M24 30H118Q184 30 184 104Q184 182 124 182Q92 182 84 150Q74 120 24 120Z', wash(DARK)) +
      rect(24, 30, 16, 90, wash(PALE, 2)) +
      path(lines(24, 30, 40, 120, 7.5, true), ink(1)) +
      rect(4, 60, 14, 30, wash(DARK, 2), 2),
  },
  {
    id: 'rug', kinds: ['building'], size: [3, 2], label: { fr: 'Tapis', en: 'Rug' },
    body:
      rect(14, 14, 272, 172, tint(CLOTH, 0.5, 2)) +
      rect(30, 30, 240, 140, ink(1.4)) +
      `<ellipse cx="150" cy="100" rx="58" ry="40" ${ink(1.6)}/>` +
      path(lines(4, 18, 14, 182, 9, true) + lines(286, 18, 296, 182, 9, true), ink(1.2)),
  },
  {
    id: 'altar', kinds: ['building', 'underground'], size: [2, 1], label: { fr: 'Autel', en: 'Altar' },
    body:
      rect(12, 22, 176, 54, wash(STONE)) +
      rect(12, 22, 176, 16, wash(PALE, 1.5)) +
      [34, 166].map((x) => circle(x, 56, 6, wash('#efe3c0', 2)) + circle(x, 56, 2, `fill="${FIRE}"`)).join('') +
      rect(84, 46, 32, 22, wash(DARK, 2), 2),
  },
  {
    id: 'pew', kinds: ['building'], size: [3, 1], label: { fr: 'Banc', en: 'Pew' },
    body: rect(6, 34, 288, 38, wash(WOOD), 3) + rect(6, 24, 288, 10, wash(DARK)) + path('M6 24V72M294 24V72', ink(5)),
  },
  {
    id: 'column', kinds: ['building'], size: [1, 1], label: { fr: 'Colonne', en: 'Column' },
    body: rect(14, 14, 72, 72, wash(STONE, 2)) + circle(50, 50, 30, wash(STONE)) + circle(50, 50, 20, ink(1.4)),
  },
  {
    id: 'statue', kinds: ['building', 'outdoor', 'underground'], size: [1, 1], label: { fr: 'Statue', en: 'Statue' },
    body: rect(12, 12, 76, 76, wash(STONE, 2)) + `<ellipse cx="50" cy="56" rx="26" ry="15" ${wash('#ddd3bd', 2.5)}/>` + circle(50, 50, 11, wash('#ddd3bd', 2.5)),
  },
  {
    id: 'stairs-up', kinds: ['building', 'underground'], size: [1, 2], label: { fr: 'Escalier (monte)', en: 'Stairs (up)' },
    body: rect(8, 6, 84, 188, wash(PALE)) + path(lines(8, 6, 92, 194, 17, true), ink(2)) + path('M50 172V40M36 58L50 38L64 58', ink(3)),
  },
  {
    id: 'stairs-down', kinds: ['building', 'underground'], size: [1, 2], label: { fr: 'Escalier (descend)', en: 'Stairs (down)' },
    body:
      rect(8, 6, 84, 188, wash('#e6d9bb')) +
      path(Array.from({ length: 10 }, (_, i) => { const y = 23 + i * 17; const inset = i * 2.2; return `M${f(8 + inset)} ${y}H${f(92 - inset)}` }).join(''), ink(2)) +
      path('M50 30V160M36 142L50 162L64 142', `${ink(3)} stroke-dasharray="10 7"`),
  },
  {
    id: 'spiral-stairs', kinds: ['building', 'underground'], size: [2, 2], label: { fr: 'Escalier à vis', en: 'Spiral stairs' },
    body:
      circle(100, 100, 84, wash(PALE)) +
      path(Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `M${f(100 + Math.cos(a) * 14)} ${f(100 + Math.sin(a) * 14)}L${f(100 + Math.cos(a + 0.35) * 84)} ${f(100 + Math.sin(a + 0.35) * 84)}` }).join(''), ink(2)) +
      circle(100, 100, 14, wash(STONE)),
  },
  {
    id: 'trapdoor', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Trappe', en: 'Trapdoor' },
    body: rect(16, 16, 68, 68, wash(WOOD)) + path(lines(16, 16, 84, 84, 17, false), ink(1.4)) + circle(50, 70, 7, `fill="none" stroke="${METAL}" stroke-width="3.5"`),
  },
  {
    id: 'plant', kinds: ['building'], size: [1, 1], label: { fr: 'Plante', en: 'Plant' },
    body: circle(50, 50, 18, wash('#b98563')) + path(blob(50, 50, 30, 7, 4, 1.35), tint(LEAF, 0.85, 2)) + circle(50, 50, 6, ink(1.5)),
  },
  {
    id: 'lab-bench', kinds: ['building', 'underground'], size: [2, 1], label: { fr: 'Paillasse', en: 'Laboratory bench' },
    body:
      rect(8, 14, 184, 60, wash(DARK), 2) +
      [[40, 36, 11], [70, 48, 8], [96, 32, 7]].map(([x, y, r]) => circle(x, y, r, tint(WATER, 0.8, 2))).join('') +
      rect(124, 26, 44, 34, wash(PALE, 1.5)) +
      path('M130 34H160M130 42H156M130 50H162', ink(1)),
  },
]

// ------------------------------------------------------------------ underground

const UNDERGROUND: Stamp[] = [
  {
    id: 'sarcophagus', kinds: ['underground'], size: [1, 2], label: { fr: 'Sarcophage', en: 'Sarcophagus' },
    body:
      path('M24 10H76L86 60L78 190H22L14 60Z', wash(STONE)) +
      path('M34 22H66L72 60L66 176H34L28 60Z', ink(1.6)) +
      circle(50, 46, 10, ink(1.6)) +
      path('M38 70L50 64L62 70M40 100H60M50 70V150', ink(1.4)),
  },
  {
    id: 'coffin', kinds: ['underground', 'building'], size: [1, 2], label: { fr: 'Cercueil', en: 'Coffin' },
    body: path('M36 8H64L84 54L70 192H30L16 54Z', wash(DARK)) + path('M40 20H60L72 56L62 178H38L28 56Z', ink(1.4)),
  },
  {
    id: 'pillar', kinds: ['underground'], size: [1, 1], label: { fr: 'Pilier', en: 'Pillar' },
    body: path(stone(50, 50, 34, 3, 8), wash(STONE)) + path('M36 36L64 64M30 50L50 70M50 30L70 50', ink(1.2)),
  },
  {
    id: 'rubble', kinds: ['underground', 'outdoor', 'building'], size: [1, 1], label: { fr: 'Éboulis', en: 'Rubble' },
    body: [[34, 36, 18, 2], [66, 30, 13, 5], [60, 64, 20, 8], [28, 70, 11, 12], [80, 76, 8, 15], [16, 46, 7, 21]].map(([x, y, r, s]) => path(stone(x, y, r, s, 6), wash(STONE, 2.5))).join(''),
  },
  {
    id: 'bones', kinds: ['underground'], size: [1, 1], label: { fr: 'Ossements', en: 'Bones' },
    body:
      circle(36, 38, 14, wash('#f1e9d4', 2.5)) +
      circle(31, 37, 3.5, 'fill="currentColor"') + circle(41, 37, 3.5, 'fill="currentColor"') +
      path('M54 52L84 74M60 82L82 50M22 70L46 80', `stroke="#f1e9d4" stroke-width="7" stroke-linecap="round"`) +
      path('M54 52L84 74M60 82L82 50M22 70L46 80', `${ink(1.4)}`),
  },
  {
    id: 'pit', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Puits sombre', en: 'Pit' },
    body: circle(50, 50, 36, wash('#4a3b2a')) + path(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return `M${f(50 + Math.cos(a) * 36)} ${f(50 + Math.sin(a) * 36)}L${f(50 + Math.cos(a) * 24)} ${f(50 + Math.sin(a) * 24)}` }).join(''), ink(1.4)),
  },
  {
    id: 'ladder', kinds: ['underground', 'building'], size: [1, 1], label: { fr: 'Échelle', en: 'Ladder' },
    body: path('M32 6V94M68 6V94', `stroke="${DARK}" stroke-width="7" stroke-linecap="round"`) + path('M32 6V94M68 6V94' + lines(32, 6, 68, 94, 14, true), ink(2)),
  },
  {
    id: 'sconce', kinds: ['underground', 'building'], size: [1, 1], label: { fr: 'Torche', en: 'Torch' },
    body: circle(50, 30, 22, `fill="${FIRE}" fill-opacity=".22"`) + path('M50 6V24', ink(4)) + circle(50, 30, 8, tint(FIRE, 1, 1.6)),
  },
  {
    id: 'stalagmites', kinds: ['underground'], size: [1, 1], label: { fr: 'Stalagmites', en: 'Stalagmites' },
    body: [[34, 34, 16], [66, 44, 12], [44, 70, 13], [76, 76, 8]].map(([x, y, r]) => circle(x, y, r, wash(STONE, 2.5)) + circle(x, y, r * 0.55, ink(1.4)) + circle(x, y, 2, 'fill="currentColor"')).join(''),
  },
  {
    id: 'ritual-circle', kinds: ['underground', 'building', 'outdoor'], size: [3, 3], label: { fr: 'Cercle rituel', en: 'Ritual circle' },
    body:
      circle(150, 150, 128, ink(3)) +
      circle(150, 150, 112, ink(1.6)) +
      path(Array.from({ length: 7 }, (_, i) => { const a = (i * 3 / 7) * Math.PI * 2 - Math.PI / 2; return `${i ? 'L' : 'M'}${f(150 + Math.cos(a) * 112)} ${f(150 + Math.sin(a) * 112)}` }).join('') + 'Z', `fill="none" stroke="#7b2a20" stroke-width="2.5" stroke-linejoin="round"`) +
      path(Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return `M${f(150 + Math.cos(a) * 114)} ${f(150 + Math.sin(a) * 114)}L${f(150 + Math.cos(a + 0.05) * 126)} ${f(150 + Math.sin(a + 0.05) * 126)}` }).join(''), ink(1.6)) +
      Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2 - Math.PI / 2; const x = 150 + Math.cos(a) * 140; const y = 150 + Math.sin(a) * 140; return circle(x, y, 6, wash('#efe3c0', 2)) + circle(x, y, 2.2, `fill="${FIRE}"`) }).join(''),
  },
  {
    id: 'idol', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Idole', en: 'Idol' },
    body:
      path('M30 14H70L86 30V70L70 86H30L14 70V30Z', wash(STONE, 2.5)) +
      path(blob(50, 50, 20, 6, 31, 1.45), wash('#8d8a6e', 2.5)) +
      path('M42 46Q50 38 58 46M44 58Q50 64 56 58', ink(1.6)),
  },
  {
    id: 'cell-bars', kinds: ['underground', 'building'], size: [1, 1], label: { fr: 'Grille', en: 'Bars' },
    body: path('M4 50H96', `stroke="${METAL}" stroke-width="9"`) + path('M4 50H96' + lines(4, 40, 96, 60, 11, false), ink(2.4)),
  },
]

// ------------------------------------------------------------------ outdoor

function roof(w: number, h: number, colour: string, hatch: number): string {
  // A gable roof from above: the ridge along the long side, tiles as short strokes.
  const along = w >= h
  const ridge = along ? `M14 ${f(h / 2)}H${f(w - 14)}` : `M${f(w / 2)} 14V${f(h - 14)}`
  let tiles = ''
  if (along) for (let x = 24; x < w - 20; x += hatch) tiles += `M${f(x)} 20V${f(h / 2 - 6)}M${f(x + hatch / 2)} ${f(h / 2 + 6)}V${f(h - 20)}`
  else for (let y = 24; y < h - 20; y += hatch) tiles += `M20 ${f(y)}H${f(w / 2 - 6)}M${f(w / 2 + 6)} ${f(y + hatch / 2)}H${f(w - 20)}`
  return rect(18, 19, w - 20, h - 20, 'fill="#37241c" opacity=".32"') +
    rect(10, 10, w - 20, h - 20, wash(colour, 4)) +
    rect(10, h / 2, w - 20, h / 2 - 10, 'fill="#482e2b" opacity=".34"') +
    path(tiles, `${ink(1.6)} opacity=".55"`) + path(ridge, ink(6)) +
    path(`M15 15H${w - 15}M15 ${h / 2 - 5}H${w - 15}`, 'stroke="#ffe2a5" stroke-width="4"')
}

const OUTDOOR: Stamp[] = [
  {
    id: 'tree', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Arbre', en: 'Tree' },
    body: circle(57, 59, 39, 'fill="#343322" opacity=".28"') + path(blob(50, 50, 38, 9, 2), wash(LEAF, 2.5)) + path(blob(42, 42, 25, 6, 7, 1.3), `fill="#bfd177" stroke="currentColor" stroke-width="1.4" opacity=".7"`) + circle(52, 52, 3, 'fill="currentColor"'),
  },
  {
    id: 'conifer', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Conifère', en: 'Conifer' },
    body: circle(57, 59, 37, 'fill="#343322" opacity=".28"') + path(star(50, 50, 46, 11, 0.74), wash(PINE, 2.5)) + path(star(46, 45, 28, 7, 0.6), `fill="#9bad74" stroke="currentColor" stroke-width="1.3" opacity=".7"`) + circle(50, 50, 3, 'fill="currentColor"'),
  },
  {
    id: 'bush', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Buisson', en: 'Bush' },
    body: [[40, 46, 18, 3], [62, 54, 16, 5], [48, 66, 14, 9]].map(([x, y, r, s]) => path(blob(x, y, r, 6, s, 1.3), wash(LEAF, 2.2))).join(''),
  },
  {
    id: 'rocks', kinds: ['outdoor', 'underground'], size: [1, 1], label: { fr: 'Rochers', en: 'Rocks' },
    body: path(stone(42, 46, 30, 4, 7), wash(STONE)) + path(stone(74, 72, 16, 11, 6), wash(STONE, 2.5)) + path('M30 40L46 58M40 30L56 46', ink(1.3)),
  },
  {
    id: 'standing-stone', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Menhir', en: 'Standing stone' },
    body: `<ellipse cx="56" cy="58" rx="30" ry="14" fill="currentColor" opacity=".18"/>` + path('M36 30Q50 18 64 30L70 64Q50 76 30 64Z', wash(STONE)) + path('M42 40L58 56M40 52L52 62', ink(1.3)),
  },
  {
    id: 'house', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Maison', en: 'House' },
    body: roof(200, 200, ROOF, 12) + rect(130, 40, 18, 18, wash(STONE, 2)),
  },
  {
    id: 'long-house', kinds: ['outdoor'], size: [3, 2], label: { fr: 'Longue maison', en: 'Long house' },
    body: roof(300, 200, ROOF, 12) + rect(60, 36, 18, 18, wash(STONE, 2)) + rect(222, 36, 18, 18, wash(STONE, 2)),
  },
  {
    id: 'barn', kinds: ['outdoor'], size: [3, 2], label: { fr: 'Grange', en: 'Barn' },
    body: roof(300, 200, SLATE, 9),
  },
  {
    id: 'church', kinds: ['outdoor'], size: [3, 5], label: { fr: 'Église', en: 'Church' },
    body:
      path('M80 90A70 70 0 0 1 220 90Z', wash(SLATE)) +
      rect(70, 80, 160, 300, wash(SLATE)) +
      path(lines(84, 80, 140, 380, 12, true) + lines(160, 86, 216, 380, 12, true), `${ink(1)} opacity=".5"`) +
      path('M150 36V380', ink(3)) +
      rect(100, 370, 100, 110, wash('#b7b2a5')) +
      path('M100 370L200 480M200 370L100 480', ink(2.4)) +
      circle(150, 425, 6, 'fill="currentColor"'),
  },
  {
    id: 'tower', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Tour', en: 'Tower' },
    body: circle(100, 100, 84, wash(SLATE)) + path(Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return `M100 100L${f(100 + Math.cos(a) * 84)} ${f(100 + Math.sin(a) * 84)}` }).join(''), ink(1.6)) + circle(100, 100, 6, 'fill="currentColor"'),
  },
  {
    id: 'well', kinds: ['outdoor', 'underground'], size: [1, 1], label: { fr: 'Puits', en: 'Well' },
    body: circle(50, 50, 34, wash(STONE)) + circle(50, 50, 21, wash('#55473a', 2)) + path('M10 50H90', `stroke="${DARK}" stroke-width="7" stroke-linecap="round"`) + path('M10 50H90', ink(1.6)),
  },
  {
    id: 'bridge', kinds: ['outdoor', 'underground'], size: [1, 3], label: { fr: 'Pont', en: 'Bridge' },
    body: rect(14, 4, 72, 292, wash(WOOD)) + path(lines(14, 4, 86, 296, 13, true), ink(1.4)) + path('M14 4V296M86 4V296', ink(5)),
  },
  {
    id: 'boat', kinds: ['outdoor', 'underground'], size: [1, 2], label: { fr: 'Barque', en: 'Rowing boat' },
    body:
      path('M50 8Q86 50 80 140Q76 186 50 192Q24 186 20 140Q14 50 50 8Z', wash(WOOD)) +
      path('M30 80H70M27 120H73M28 160H72', ink(2.4)) +
      path('M8 112L40 100M92 112L60 100', `stroke="${DARK}" stroke-width="4" stroke-linecap="round"`),
  },
  {
    id: 'gravestone', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Tombe', en: 'Grave' },
    body: `<ellipse cx="50" cy="60" rx="22" ry="32" fill="#889957" fill-opacity=".5" stroke="currentColor" stroke-width="1.4"/>` + path('M36 24Q36 12 50 12Q64 12 64 24V34H36Z', wash(STONE, 2.5)),
  },
  {
    id: 'cross', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Croix', en: 'Cross' },
    body: path('M44 12H56V40H80V52H56V88H44V52H20V40H44Z', wash(STONE, 2.5)),
  },
  {
    id: 'lamppost', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Réverbère', en: 'Street lamp' },
    body: circle(50, 50, 34, 'fill="#e9cf7f" fill-opacity=".28"') + circle(50, 50, 9, wash('#e9cf7f', 2.4)) + circle(50, 50, 3, 'fill="currentColor"'),
  },
  {
    id: 'fence', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Clôture', en: 'Fence' },
    body: path('M0 50H100', ink(2.4)) + path('M0 44H100', ink(1.2)) + [6, 50, 94].map((x) => rect(x - 4, 44, 8, 12, wash(DARK, 1.6))).join(''),
  },
  {
    id: 'tent', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Tente', en: 'Tent' },
    body: rect(14, 18, 72, 64, wash('#d8c9a2')) + path('M14 50H86M14 18L50 50L14 82M86 18L50 50L86 82', ink(1.8)),
  },
  {
    id: 'car', kinds: ['outdoor'], size: [1, 2], label: { fr: 'Automobile', en: 'Motor car' },
    body:
      [[16, 44], [84, 44], [16, 156], [84, 156]].map(([x, y]) => rect(x - 7, y - 16, 14, 32, 'fill="currentColor"', 4)).join('') +
      rect(20, 16, 60, 168, wash('#6f6a5e'), 14) +
      rect(28, 74, 44, 74, wash('#d7d0bd', 2), 6) +
      path('M28 74H72M20 50H80', ink(2)) +
      path(lines(30, 18, 70, 48, 7, false), ink(1)),
  },
  {
    id: 'haystack', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Meule de foin', en: 'Haystack' },
    body: circle(50, 50, 36, wash('#dcc277')) + path(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return `M${f(50 + Math.cos(a) * 10)} ${f(50 + Math.sin(a) * 10)}L${f(50 + Math.cos(a + 0.2) * 32)} ${f(50 + Math.sin(a + 0.2) * 32)}` }).join(''), ink(1.2)),
  },
  {
    id: 'cart', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Charrette', en: 'Cart' },
    body: rect(24, 16, 52, 58, wash(WOOD)) + path(lines(24, 16, 76, 74, 12, true), ink(1.2)) + rect(12, 34, 10, 24, 'fill="currentColor"', 3) + rect(78, 34, 10, 24, 'fill="currentColor"', 3) + path('M42 74L46 96M58 74L54 96', ink(3)),
  },
]


// ------------------------------------------------------------------ more furniture and props

const radial = (cx: number, cy: number, r0: number, r1: number, n: number, turn = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + turn
    return `M${f(cx + Math.cos(a) * r0)} ${f(cy + Math.sin(a) * r0)}L${f(cx + Math.cos(a) * r1)} ${f(cy + Math.sin(a) * r1)}`
  }).join('')
const dot = (cx: number, cy: number, r = 2.5) => circle(cx, cy, r, 'fill="currentColor"')
const GLASS = '#cfdcd8'
const PAPER = '#efe6cf'
const BONE = '#f1e9d4'
const BRASS = '#c9a24a'
const RED = '#a8564a'
const SOIL = '#b99a6c'

const MORE_BUILDING: Stamp[] = [
  {
    id: 'clock', kinds: ['building'], size: [1, 1], label: { fr: 'Horloge comtoise', en: 'Grandfather clock' },
    body: rect(26, 8, 48, 34, wash(DARK)) + circle(50, 25, 10, wash(PAPER, 2)) + path('M50 25V18M50 25L55 28', ink(1.5)),
  },
  {
    id: 'upright-piano', kinds: ['building'], size: [2, 1], label: { fr: 'Piano droit', en: 'Upright piano' },
    body: rect(14, 8, 172, 40, wash(DARK)) + rect(30, 48, 140, 12, wash(PALE, 2)) + path(lines(30, 48, 170, 60, 8, false), ink(1)) + rect(78, 70, 44, 18, wash(DARK, 2), 3),
  },
  {
    id: 'dresser', kinds: ['building'], size: [2, 1], label: { fr: 'Commode', en: 'Chest of drawers' },
    body: rect(16, 8, 168, 46, wash(WOOD)) + path('M72 8V54M128 8V54', ink(1.6)) + [44, 100, 156].map((x) => dot(x, 40)).join('') + circle(150, 24, 9, tint(GLASS, 0.9, 1.5)),
  },
  {
    id: 'nightstand', kinds: ['building'], size: [1, 1], label: { fr: 'Table de chevet', en: 'Nightstand' },
    body: rect(24, 14, 52, 44, wash(WOOD), 3) + circle(50, 34, 11, tint('#e8d18c', 1, 2)) + dot(50, 34, 3),
  },
  {
    id: 'cradle', kinds: ['building'], size: [1, 1], label: { fr: 'Berceau', en: 'Cradle' },
    body: rect(22, 16, 56, 70, wash(WOOD), 20) + rect(30, 26, 40, 50, tint(PALE, 1, 1.5), 14) + path('M30 40H70', ink(1.2)),
  },
  {
    id: 'bench', kinds: ['building', 'outdoor', 'underground'], size: [2, 1], label: { fr: 'Banc', en: 'Bench' },
    body: rect(10, 36, 180, 28, wash(WOOD), 4) + path(lines(10, 36, 190, 64, 9, true), ink(1)),
  },
  {
    id: 'display-case', kinds: ['building'], size: [2, 1], label: { fr: 'Vitrine', en: 'Display case' },
    body: rect(10, 12, 180, 64, wash(DARK)) + rect(20, 22, 160, 44, tint(GLASS, 0.85, 1.5)) + path('M60 30l14 10M110 50l20 -14M150 30l10 12', ink(1.4)),
  },
  {
    id: 'safe', kinds: ['building'], size: [1, 1], label: { fr: 'Coffre-fort', en: 'Safe' },
    body: rect(18, 12, 64, 60, wash('#77756c')) + circle(50, 42, 12, wash(METAL, 2)) + path(radial(50, 42, 4, 12, 8), ink(1.2)),
  },
  {
    id: 'filing-cabinet', kinds: ['building'], size: [1, 1], label: { fr: 'Classeur', en: 'Filing cabinet' },
    body: rect(16, 8, 68, 40, wash(METAL)) + path('M50 8V48', ink(1.4)) + rect(26, 30, 16, 5, wash(PALE, 1)) + rect(58, 30, 16, 5, wash(PALE, 1)),
  },
  {
    id: 'sink', kinds: ['building'], size: [1, 1], label: { fr: 'Lavabo', en: 'Washbasin' },
    body: rect(16, 8, 68, 46, wash('#f2eee2'), 8) + `<ellipse cx="50" cy="32" rx="22" ry="14" ${tint(WATER, 0.6, 2)}/>` + dot(50, 14, 4),
  },
  {
    id: 'toilet', kinds: ['building'], size: [1, 1], label: { fr: 'Toilettes', en: 'Toilet' },
    body: rect(28, 8, 44, 20, wash('#f2eee2'), 4) + `<ellipse cx="50" cy="54" rx="20" ry="26" ${wash('#f2eee2')}/>` + `<ellipse cx="50" cy="56" rx="12" ry="16" ${tint(WATER, 0.6, 1.5)}/>`,
  },
  {
    id: 'operating-table', kinds: ['building', 'underground'], size: [1, 2], label: { fr: 'Table d’opération', en: 'Operating table' },
    body: rect(22, 14, 56, 172, wash(METAL), 6) + rect(30, 22, 40, 156, tint(PALE, 1, 1.5), 4) + path('M22 70H78M22 130H78', `stroke="${DARK}" stroke-width="5"`) + rect(82, 120, 16, 36, wash(METAL, 2), 2),
  },
  {
    id: 'cot', kinds: ['building', 'underground'], size: [1, 2], label: { fr: 'Lit de camp', en: 'Cot' },
    body: rect(24, 12, 52, 176, wash(METAL, 2.5), 2) + rect(28, 16, 44, 168, tint('#d8cdb1', 1, 1.5)) + rect(32, 22, 36, 18, wash(PALE, 1.5), 6),
  },
  {
    id: 'shelves', kinds: ['building', 'underground'], size: [2, 1], label: { fr: 'Étagères', en: 'Shelves' },
    body: rect(6, 8, 188, 32, wash(WOOD)) + [[24, 24, 7], [48, 20, 6], [70, 26, 8], [104, 22, 6], [128, 26, 7], [160, 22, 8]].map(([x, y, r]) => circle(x, y, r, tint(rand3(x), 1, 1.4))).join(''),
  },
  {
    id: 'wine-rack', kinds: ['building', 'underground'], size: [2, 1], label: { fr: 'Casier à bouteilles', en: 'Wine rack' },
    body: rect(6, 8, 188, 36, wash(DARK)) + Array.from({ length: 12 }, (_, i) => circle(20 + i * 14.5, 26, 5, tint('#5c6b4a', 1, 1.2))).join(''),
  },
  {
    id: 'billiard-table', kinds: ['building'], size: [3, 2], label: { fr: 'Billard', en: 'Billiard table' },
    body: rect(20, 30, 260, 140, wash(DARK)) + rect(36, 46, 228, 108, tint('#6f8a5e', 1, 1.5)) + [[38, 48], [150, 46], [262, 48], [38, 152], [150, 154], [262, 152]].map(([x, y]) => dot(x, y, 6)).join('') + circle(110, 100, 6, wash(PALE, 1.5)) + circle(200, 92, 6, wash(RED, 1.5)),
  },
  {
    id: 'organ', kinds: ['building'], size: [2, 1], label: { fr: 'Orgue', en: 'Organ' },
    body: rect(8, 6, 184, 30, wash(DARK)) + path(Array.from({ length: 15 }, (_, i) => `M${f(20 + i * 11)} 8V${f(18 + (i % 4) * 4)}`).join(''), `stroke="${BRASS}" stroke-width="5" stroke-linecap="round"`) + rect(40, 40, 120, 16, wash(PALE, 2)) + rect(70, 66, 60, 18, wash(DARK, 2), 3),
  },
  {
    id: 'pulpit', kinds: ['building'], size: [1, 1], label: { fr: 'Chaire', en: 'Pulpit' },
    body: path('M50 12L84 30V70L50 88L16 70V30Z', wash(WOOD)) + path('M50 26L72 38V62L50 74L28 62V38Z', ink(1.4)) + rect(36, 40, 28, 18, wash(PAPER, 1.5)),
  },
  {
    id: 'font', kinds: ['building'], size: [1, 1], label: { fr: 'Fonts baptismaux', en: 'Font' },
    body: path('M50 10L80 22L90 50L80 78L50 90L20 78L10 50L20 22Z', wash(STONE)) + circle(50, 50, 22, tint(WATER, 0.8, 2)),
  },
  {
    id: 'confessional', kinds: ['building'], size: [2, 1], label: { fr: 'Confessionnal', en: 'Confessional' },
    body: rect(8, 10, 184, 70, wash(DARK)) + path('M70 10V80M130 10V80', ink(2.4)) + path(lines(70, 20, 130, 70, 10, true), `${ink(1)} opacity=".6"`),
  },
  {
    id: 'candelabra', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Chandelier', en: 'Candelabra' },
    body: circle(50, 50, 30, 'fill="#e9cf7f" fill-opacity=".25"') + circle(50, 50, 10, wash(BRASS, 2)) + [0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return circle(50 + Math.cos(a) * 22, 50 + Math.sin(a) * 22, 5, wash(PALE, 1.5)) + dot(50 + Math.cos(a) * 22, 50 + Math.sin(a) * 22, 1.8) }).join(''),
  },
  {
    id: 'lectern', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Lutrin', en: 'Lectern' },
    body: rect(26, 26, 48, 40, wash(WOOD), 3) + `<g transform="rotate(-6 50 46)">${rect(32, 32, 36, 28, wash(PAPER, 1.5))}${path('M50 32V60M36 40H46M54 40H64M36 48H46M54 48H64', ink(0.9))}</g>`,
  },
  {
    id: 'globe', kinds: ['building'], size: [1, 1], label: { fr: 'Globe', en: 'Globe' },
    body: circle(50, 50, 26, wash('#c5b88a')) + `<ellipse cx="50" cy="50" rx="11" ry="26" ${ink(1.2)}/>` + path('M24 50H76M28 38H72M28 62H72', ink(1.2)) + circle(50, 50, 32, ink(2.5)),
  },
  {
    id: 'telescope', kinds: ['building', 'outdoor'], size: [1, 1], label: { fr: 'Télescope', en: 'Telescope' },
    body: path('M50 60L28 84M50 60L72 84M50 60V88', ink(2.4)) + `<g transform="rotate(-35 50 50)">${rect(22, 42, 62, 14, wash(BRASS), 4)}${rect(80, 39, 10, 20, wash(BRASS, 2), 2)}</g>`,
  },
  {
    id: 'workbench', kinds: ['building', 'outdoor'], size: [2, 1], label: { fr: 'Établi', en: 'Workbench' },
    body: rect(8, 10, 184, 50, wash(WOOD)) + path(lines(8, 10, 192, 60, 12.5, true), ink(1)) + path('M40 22L70 30M120 20h22v14h-22z', ink(2)) + circle(165, 40, 7, wash(METAL, 1.5)),
  },
  {
    id: 'mirror', kinds: ['building'], size: [1, 1], label: { fr: 'Miroir', en: 'Mirror' },
    body: rect(16, 10, 68, 14, wash(DARK)) + rect(22, 13, 56, 8, tint(GLASS, 1, 1)) + path('M30 15L38 19M60 14L70 20', `stroke="#fff" stroke-width="1.5"`),
  },
  {
    id: 'painting', kinds: ['building'], size: [1, 1], label: { fr: 'Tableau', en: 'Painting' },
    body: rect(12, 8, 76, 12, wash(BRASS)) + rect(18, 10, 64, 8, tint('#6d5a44', 1, 1)),
  },
  {
    id: 'cage', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Cage', en: 'Cage' },
    body: rect(16, 16, 68, 68, ink(3)) + path(lines(16, 16, 84, 84, 11, false) + lines(16, 16, 84, 84, 11, true), `${ink(1.4)} opacity=".8"`),
  },
  {
    id: 'specimen-jars', kinds: ['building', 'underground'], size: [1, 1], label: { fr: 'Bocaux', en: 'Specimen jars' },
    body: [[32, 34, 15], [66, 30, 12], [50, 66, 17]].map(([x, y, r]) => circle(x, y, r, tint('#b9c79a', 0.85, 2)) + `<ellipse cx="${x}" cy="${y + 2}" rx="${r * 0.45}" ry="${r * 0.3}" fill="#8b6f5a" opacity=".7"/>`).join(''),
  },
  {
    id: 'radio', kinds: ['building'], size: [1, 1], label: { fr: 'Poste de TSF', en: 'Wireless set' },
    body: rect(16, 22, 68, 46, wash(DARK), 10) + circle(36, 45, 12, tint('#d8c9a2', 1, 1.5)) + path(lines(26, 36, 46, 56, 4, true), ink(0.8)) + dot(62, 40, 4) + dot(74, 40, 4),
  },
  {
    id: 'sacks', kinds: ['building', 'outdoor', 'underground'], size: [1, 1], label: { fr: 'Sacs de grain', en: 'Grain sacks' },
    body: [[34, 36, 0], [64, 38, 20], [48, 66, -15]].map(([x, y, a]) => `<g transform="rotate(${a} ${x} ${y})">${rect(x - 16, y - 13, 32, 26, wash('#d9c28f', 2.2), 8)}${path(`M${x - 6} ${y - 13}l6 -5l6 5`, ink(1.4))}</g>`).join(''),
  },
  {
    id: 'firewood', kinds: ['building', 'outdoor'], size: [1, 1], label: { fr: 'Bois de chauffage', en: 'Firewood' },
    body: [[30, 30], [50, 30], [70, 30], [40, 48], [60, 48], [50, 66], [30, 66], [70, 66]].map(([x, y]) => circle(x, y, 10, wash(WOOD, 2)) + circle(x, y, 4, ink(1))).join(''),
  },
  {
    id: 'typewriter', kinds: ['building'], size: [1, 1], label: { fr: 'Machine à écrire', en: 'Typewriter' },
    body: rect(16, 30, 68, 46, wash('#4a4740'), 6) + rect(28, 16, 44, 18, wash(PAPER, 1.5)) + path(lines(22, 44, 78, 70, 6, true), `stroke="${PALE}" stroke-width="2" stroke-dasharray="3 3"`),
  },
]

const MORE_UNDERGROUND: Stamp[] = [
  {
    id: 'mine-cart', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Wagonnet', en: 'Mine cart' },
    body: rect(24, 14, 52, 72, wash('#6f6a5e')) + rect(32, 22, 36, 56, tint('#4a3b2a', 1, 1.5)) + [[22, 28], [78, 28], [22, 72], [78, 72]].map(([x, y]) => rect(x - 4, y - 8, 8, 16, 'fill="currentColor"', 2)).join(''),
  },
  {
    id: 'rails', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Rails', en: 'Rails' },
    body: path(lines(0, 0, 100, 100, 20, true), `stroke="${DARK}" stroke-width="8"`) + path('M30 0V100M70 0V100', `stroke="${METAL}" stroke-width="5"`) + path('M30 0V100M70 0V100', ink(1.2)),
  },
  {
    id: 'support-beams', kinds: ['underground'], size: [1, 1], label: { fr: 'Étais', en: 'Pit props' },
    body: path('M8 50H92', `stroke="${WOOD}" stroke-width="12"`) + path('M8 50H92', ink(1.4)) + rect(4, 40, 14, 20, wash(DARK, 2)) + rect(82, 40, 14, 20, wash(DARK, 2)),
  },
  {
    id: 'skeleton', kinds: ['underground', 'building', 'outdoor'], size: [1, 2], label: { fr: 'Squelette', en: 'Skeleton' },
    body:
      circle(50, 28, 13, wash(BONE, 2)) + dot(45, 27, 3) + dot(55, 27, 3) +
      path('M50 42V120M34 56H66M36 66H64M36 76H64M38 86H62M50 50L24 96M50 50L78 92M44 122L38 182M56 122L64 180', `stroke="${BONE}" stroke-width="6" stroke-linecap="round"`) +
      path('M50 42V120M34 56H66M36 66H64M36 76H64M38 86H62M50 50L24 96M50 50L78 92M44 122L38 182M56 122L64 180', ink(1.2)),
  },
  {
    id: 'burial-niches', kinds: ['underground'], size: [2, 1], label: { fr: 'Niches funéraires', en: 'Burial niches' },
    body: rect(4, 6, 192, 36, wash(STONE)) + [0, 1, 2, 3].map((i) => rect(12 + i * 46, 12, 38, 24, wash('#5a4a3a', 1.5), 10) + circle(31 + i * 46, 24, 4, wash(BONE, 1))).join(''),
  },
  {
    id: 'urn', kinds: ['underground', 'building'], size: [1, 1], label: { fr: 'Urne', en: 'Urn' },
    body: circle(50, 50, 22, wash('#8f7a5c')) + circle(50, 50, 12, wash('#5a4a3a', 1.5)) + circle(50, 50, 28, `${ink(1)} stroke-dasharray="3 4"`),
  },
  {
    id: 'cocoons', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Cocons', en: 'Cocoons' },
    body: [[34, 36, 14, 22], [66, 42, 12, 18], [46, 70, 13, 18]].map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${wash('#d9d3b6', 2)}/>` + path(`M${x - rx} ${y}Q${x} ${y - 6} ${x + rx} ${y}M${x - rx + 2} ${y + 8}Q${x} ${y + 2} ${x + rx - 2} ${y + 8}`, ink(1))).join('') + path('M10 10L34 20M90 14L68 30M12 90L40 76', `${ink(0.8)} opacity=".6"`),
  },
  {
    id: 'candles', kinds: ['underground', 'building', 'outdoor'], size: [1, 1], label: { fr: 'Bougies', en: 'Candles' },
    body: circle(50, 50, 34, 'fill="#e9cf7f" fill-opacity=".22"') + [[36, 40], [60, 36], [50, 60], [70, 62], [30, 64]].map(([x, y]) => circle(x, y, 6, wash(PALE, 1.5)) + circle(x, y, 2.2, `fill="${FIRE}"`)).join(''),
  },
  {
    id: 'cauldron', kinds: ['underground', 'building', 'outdoor'], size: [1, 1], label: { fr: 'Chaudron', en: 'Cauldron' },
    body: circle(50, 50, 32, wash('#3f3c36')) + circle(50, 50, 24, tint('#6f8a5e', 1, 1.5)) + circle(42, 46, 4, ink(1)) + circle(58, 56, 3, ink(1)) + path('M14 50H4M86 50H96', ink(3)),
  },
  {
    id: 'stone-door', kinds: ['underground'], size: [1, 1], label: { fr: 'Dalle de pierre', en: 'Stone slab' },
    body: rect(8, 36, 84, 28, wash(STONE)) + path('M20 50H80M30 42L40 58M60 42L70 58', ink(1.2)),
  },
  {
    id: 'campfire', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Feu de camp', en: 'Campfire' },
    body: circle(50, 50, 36, 'fill="#e9a05a" fill-opacity=".2"') + Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return path(stone(50 + Math.cos(a) * 26, 50 + Math.sin(a) * 26, 7, i + 3, 6), wash(STONE, 1.6)) }).join('') + path('M36 40L64 60M36 60L64 40', `stroke="${DARK}" stroke-width="6" stroke-linecap="round"`) + path('M42 54Q50 30 58 54Q50 46 42 54Z', tint(FIRE, 1, 1.4)),
  },
  {
    id: 'skulls', kinds: ['underground'], size: [1, 1], label: { fr: 'Crânes', en: 'Skulls' },
    body: [[34, 38], [60, 32], [48, 58], [72, 58], [28, 64]].map(([x, y]) => circle(x, y, 10, wash(BONE, 1.8)) + dot(x - 3.5, y - 1, 2) + dot(x + 3.5, y - 1, 2)).join(''),
  },
  {
    id: 'mushrooms', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Champignons', en: 'Fungi' },
    body: [[30, 34, 12], [58, 28, 9], [68, 58, 14], [38, 66, 10], [80, 30, 6]].map(([x, y, r]) => circle(x, y, r, wash('#c9b48a', 1.8)) + path(radial(x, y, r * 0.25, r * 0.85, 8), ink(0.7))).join(''),
  },
  {
    id: 'chains', kinds: ['underground', 'building'], size: [1, 1], label: { fr: 'Chaînes', en: 'Chains' },
    body: path('M10 10Q40 60 90 30', `fill="none" stroke="${METAL}" stroke-width="7" stroke-dasharray="9 3"`) + path('M14 90Q50 50 86 84', `fill="none" stroke="${METAL}" stroke-width="7" stroke-dasharray="9 3"`) + circle(10, 10, 6, wash(METAL, 2)) + circle(86, 84, 6, wash(METAL, 2)),
  },
  {
    id: 'tunnel-mouth', kinds: ['underground', 'outdoor'], size: [1, 1], label: { fr: 'Bouche de tunnel', en: 'Tunnel mouth' },
    body: path('M10 90V50A40 40 0 0 1 90 50V90Z', wash('#4a3b2a')) + path('M10 90V50A40 40 0 0 1 90 50V90', `fill="none" stroke="${STONE}" stroke-width="8"`) + path('M10 90V50A40 40 0 0 1 90 50V90', ink(1.4)),
  },
]

const MORE_OUTDOOR: Stamp[] = [
  {
    id: 'dead-tree', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Arbre mort', en: 'Dead tree' },
    body: path('M50 50L20 18M50 50L84 22M50 50L82 80M50 50L16 76M50 50L52 8M34 34L24 40M70 34L76 18M68 68L84 66M30 66L28 84', ink(2.6)) + circle(50, 50, 6, wash(DARK, 2)),
  },
  {
    id: 'stump', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Souche', en: 'Stump' },
    body: circle(50, 50, 20, wash(WOOD)) + circle(50, 50, 13, ink(1)) + circle(50, 50, 6, ink(1)) + path('M30 50L14 56M66 40L82 34M56 68L60 84', ink(3)),
  },
  {
    id: 'hedge', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Haie', en: 'Hedge' },
    body: path(blob(26, 50, 18, 6, 41, 1.25) + blob(56, 48, 20, 6, 43, 1.25) + blob(84, 52, 16, 5, 47, 1.25), wash(PINE, 2)),
  },
  {
    id: 'flowerbed', kinds: ['outdoor', 'building'], size: [1, 1], label: { fr: 'Massif de fleurs', en: 'Flowerbed' },
    body: rect(10, 20, 80, 60, wash(SOIL, 2), 10) + [[24, 34], [44, 30], [66, 36], [80, 30], [30, 58], [52, 54], [72, 62], [40, 70]].map(([x, y], i) => circle(x, y, 5, wash(i % 2 ? RED : '#e0c36a', 1.2))).join(''),
  },
  {
    id: 'crops', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Champ cultivé', en: 'Crop field' },
    body: rect(6, 6, 188, 188, tint('#cdb978', 0.8, 2)) + path(lines(6, 6, 194, 194, 12, true), `stroke="#8a7a46" stroke-width="2" stroke-dasharray="6 4"`),
  },
  {
    id: 'windmill', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Moulin à vent', en: 'Windmill' },
    body: circle(100, 100, 46, wash(SLATE)) + path(radial(100, 100, 0, 46, 12), `${ink(1)} opacity=".6"`) + `<g transform="rotate(20 100 100)">${[0, 1, 2, 3].map((i) => `<g transform="rotate(${i * 90} 100 100)">${rect(94, 8, 12, 88, wash(WOOD, 2))}${path(lines(94, 8, 106, 90, 10, true), ink(0.8))}</g>`).join('')}</g>` + circle(100, 100, 8, wash(DARK, 2)),
  },
  {
    id: 'lighthouse', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Phare', en: 'Lighthouse' },
    body: circle(100, 100, 90, 'fill="#f2dc8a" fill-opacity=".2"') + circle(100, 100, 56, wash('#e8e2d2')) + circle(100, 100, 42, wash(RED)) + circle(100, 100, 24, wash('#f2dc8a', 2)) + path(radial(100, 100, 24, 42, 8), ink(1.2)),
  },
  {
    id: 'shed', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Cabane', en: 'Shed' },
    body: rect(10, 14, 80, 72, wash(WOOD)) + path(lines(10, 14, 90, 86, 9, false), `${ink(1)} opacity=".6"`) + path('M10 50H90', ink(2.4)),
  },
  {
    id: 'bandstand', kinds: ['outdoor'], size: [2, 2], label: { fr: 'Kiosque', en: 'Bandstand' },
    body: path('M100 14L161 39L186 100L161 161L100 186L39 161L14 100L39 39Z', wash(SLATE)) + path(radial(100, 100, 0, 86, 8, Math.PI / 8), ink(1.6)) + circle(100, 100, 8, wash(BRASS, 2)),
  },
  {
    id: 'fountain', kinds: ['outdoor', 'building'], size: [2, 2], label: { fr: 'Fontaine', en: 'Fountain' },
    body: circle(100, 100, 80, wash(STONE)) + circle(100, 100, 66, tint(WATER, 0.9, 2)) + circle(100, 100, 20, wash(STONE, 2)) + circle(100, 100, 40, `${ink(1)} stroke-dasharray="4 6"`) + circle(100, 100, 52, `${ink(1)} stroke-dasharray="4 8"`),
  },
  {
    id: 'market-stall', kinds: ['outdoor'], size: [2, 1], label: { fr: 'Étal', en: 'Market stall' },
    body: rect(8, 10, 184, 56, wash('#e8dcc0')) + path(lines(8, 10, 192, 66, 23, false), `stroke="${RED}" stroke-width="10" opacity=".75"`) + rect(8, 10, 184, 56, ink(2.5)) + [[40, 80], [80, 82], [120, 80], [160, 82]].map(([x, y]) => circle(x, y, 7, wash(rand3(x), 1.5))).join(''),
  },
  {
    id: 'signpost', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Poteau indicateur', en: 'Signpost' },
    body: circle(50, 50, 5, wash(DARK, 2)) + path('M50 50L86 30L92 36L56 56ZM50 50L14 72L10 64L46 44Z', wash(WOOD, 2)),
  },
  {
    id: 'mausoleum', kinds: ['outdoor'], size: [2, 3], label: { fr: 'Mausolée', en: 'Mausoleum' },
    body: rect(20, 30, 160, 250, wash(STONE)) + path('M20 30L100 120L180 30M20 280L100 190L180 280M100 120V190', ink(2)) + rect(70, 270, 60, 26, wash('#9c958a', 2)) + path('M100 140V170M88 152H112', ink(3)),
  },
  {
    id: 'obelisk', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Obélisque', en: 'Obelisk' },
    body: rect(18, 18, 64, 64, wash(STONE, 2)) + rect(32, 32, 36, 36, wash('#ddd3bd', 2)) + path('M32 32L68 68M68 32L32 68', ink(1.4)),
  },
  {
    id: 'scarecrow', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Épouvantail', en: 'Scarecrow' },
    body: path('M12 50H88', `stroke="${DARK}" stroke-width="6" stroke-linecap="round"`) + path('M20 50H80', `stroke="#a37a52" stroke-width="16" stroke-linecap="round"`) + circle(50, 50, 16, wash('#cdb978', 2)) + path(radial(50, 50, 16, 22, 10), ink(1)),
  },
  {
    id: 'beehives', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Ruches', en: 'Beehives' },
    body: [[30, 32], [70, 32], [50, 68]].map(([x, y]) => circle(x, y, 15, wash('#dcc277', 2)) + circle(x, y, 9, ink(1)) + circle(x, y, 3, 'fill="currentColor"')).join(''),
  },
  {
    id: 'wagon', kinds: ['outdoor'], size: [1, 2], label: { fr: 'Roulotte', en: 'Caravan wagon' },
    body: rect(20, 30, 60, 150, wash(RED)) + path(lines(20, 30, 80, 180, 12, true), `${ink(1)} opacity=".5"`) + path('M50 30V180', ink(2)) + [[16, 70], [84, 70], [16, 150], [84, 150]].map(([x, y]) => rect(x - 5, y - 14, 10, 28, 'fill="currentColor"', 3)).join('') + path('M42 30L40 6M58 30L60 6', ink(3)),
  },
  {
    id: 'lorry', kinds: ['outdoor'], size: [1, 2], label: { fr: 'Camion', en: 'Lorry' },
    body: [[16, 40], [84, 40], [16, 130], [84, 130], [16, 166], [84, 166]].map(([x, y]) => rect(x - 7, y - 14, 14, 28, 'fill="currentColor"', 4)).join('') + rect(22, 12, 56, 52, wash('#556b5a'), 8) + rect(30, 46, 40, 14, wash('#d7d0bd', 1.5), 3) + rect(18, 68, 64, 120, wash(WOOD)) + path(lines(18, 68, 82, 188, 12, true), ink(1)),
  },
  {
    id: 'sailboat', kinds: ['outdoor'], size: [2, 4], label: { fr: 'Voilier', en: 'Sailing boat' },
    body: path('M100 10Q170 110 160 280Q150 380 100 392Q50 380 40 280Q30 110 100 10Z', wash(WOOD)) + path('M100 30V370', ink(1.4)) + path('M100 120L150 300H100Z', tint('#efe7d4', 0.9, 2)) + circle(100, 120, 7, wash(DARK, 2)) + path(lines(52, 330, 148, 380, 14, true), ink(1)),
  },
  {
    id: 'stone-circle', kinds: ['outdoor'], size: [3, 3], label: { fr: 'Cercle de pierres', en: 'Stone circle' },
    body: circle(150, 150, 110, `${ink(1)} stroke-dasharray="3 7" opacity=".7"`) + Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return path(stone(150 + Math.cos(a) * 110, 150 + Math.sin(a) * 110, 18, i * 5 + 1, 6), wash(STONE, 2.4)) }).join('') + path(stone(150, 150, 22, 77, 7), wash('#b8ad95', 2.4)),
  },
  {
    id: 'cairn', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Cairn', en: 'Cairn' },
    body: [[50, 50, 22, 1], [34, 40, 10, 5], [64, 38, 11, 9], [62, 66, 10, 13], [36, 64, 9, 17], [50, 50, 10, 21]].map(([x, y, r, sd]) => path(stone(x, y, r, sd, 6), wash(STONE, 2))).join(''),
  },
  {
    id: 'telegraph-pole', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Poteau télégraphique', en: 'Telegraph pole' },
    body: path('M0 44H100M0 56H100', `${ink(0.8)} opacity=".7"`) + rect(22, 46, 56, 8, wash(DARK, 1.5)) + circle(50, 50, 7, wash(WOOD, 2)),
  },
  {
    id: 'reeds', kinds: ['outdoor'], size: [1, 1], label: { fr: 'Roseaux', en: 'Reeds' },
    body: path(Array.from({ length: 18 }, (_, i) => { const x = 14 + noise(i) * 72; const y = 20 + noise(i + 40) * 66; return `M${f(x)} ${f(y + 10)}l${f((noise(i + 7) - 0.5) * 10)} -14` }).join(''), `${ink(1.6)}`) + path(Array.from({ length: 6 }, (_, i) => `M${f(20 + noise(i + 3) * 60)} ${f(26 + noise(i + 9) * 50)}h0.1`).join(''), `stroke="${DARK}" stroke-width="5" stroke-linecap="round"`),
  },
  {
    id: 'pier', kinds: ['outdoor'], size: [1, 3], label: { fr: 'Ponton', en: 'Jetty' },
    body: rect(20, 0, 60, 300, wash(WOOD)) + path(lines(20, 0, 80, 300, 10, true), ink(1)) + [20, 80].flatMap((x) => [40, 140, 240].map((y) => circle(x, y, 7, wash(DARK, 1.6)))).join(''),
  },
]

/** A muted colour picked from a number (jars, fruit, books). */
function rand3(n: number): string {
  return ['#a8564a', '#6f8a5e', '#c9a24a', '#5f6f86', '#8a6f9e'][Math.abs(Math.round(n)) % 5]
}

export const STAMP_LIST: readonly Stamp[] = [...BUILDING, ...MORE_BUILDING, ...UNDERGROUND, ...MORE_UNDERGROUND, ...OUTDOOR, ...MORE_OUTDOOR]

export type StampId = string

/**
 * Stamps by id. Without a prototype: ids come from files and model answers, and "constructor" or
 * "toString" must be unknown stamps like any other, for `in` and for a plain lookup alike.
 */
export const STAMPS: Readonly<Record<StampId, Stamp>> = Object.assign(Object.create(null) as Record<StampId, Stamp>, Object.fromEntries(STAMP_LIST.map((s) => [s.id, s])))

/** The stamps a kind of map offers, its own first. */
export const stampsFor = (kind: MapKind): Stamp[] => [...STAMP_LIST.filter((s) => s.kinds[0] === kind), ...STAMP_LIST.filter((s) => s.kinds[0] !== kind && s.kinds.includes(kind)), ...STAMP_LIST.filter((s) => !s.kinds.includes(kind))]
