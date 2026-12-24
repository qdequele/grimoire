import { groundAt, refineGrid, WALLISH, type MapDoc } from '../kit/model.ts'

/** A small opening in a previously coarser wall needs a clear approach from both sides.
 * Only thin the single solid wall block being edited, leaving junctions intact. */
function openWall(doc: MapDoc, x: number, y: number, span: number) {
  for (let size: number = doc.resolution ?? 1; size > span; size /= 2) {
    const left = x - x % size
    const top = y - y % size
    const rows = doc.ground.slice(top, top + size)
    if (!rows.every(row => row.slice(left, left + size) === '#'.repeat(size))) continue
    const wall = (x: number, y: number) => WALLISH.has(groundAt(doc, x, y))
    const across = wall(left - 1, y) && wall(left + size, y)
    const down = wall(x, top - 1) && wall(x, top + size)
    if (across === down) continue
    const ground = doc.ground.slice()
    for (let j = top; j < top + size; j++) {
      const row = [...ground[j]]
      for (let i = left; i < left + size; i++) {
        if (across ? j >= y && j < y + span : i >= x && i < x + span) continue
        row[i] = '.'
      }
      ground[j] = row.join('')
    }
    return ground
  }
  return doc.ground
}

/** Each brush covers one square of the selected grid. A coarser brush only replaces
 * the tiles underneath it, leaving the rest of a detailed map untouched. */
export function paintTile(doc: MapDoc, x: number, y: number, divisions: number, c: string): MapDoc {
  if (x < 0 || y < 0 || x >= doc.cols * divisions || y >= doc.rows * divisions) return doc
  const next = refineGrid(doc, divisions)
  const span = (next.resolution ?? 1) / divisions
  const replacement = c.repeat(span)
  const left = x * span
  let ground = next.ground
  if ('dsw'.includes(c) && next.kind !== 'underground') {
    ground = openWall(next, left, y * span, span)
  }
  for (let row = y * span; row < (y + 1) * span; row++) {
    const line = ground[row]
    if (line.slice(left, left + span) === replacement) continue
    if (ground === next.ground) ground = ground.slice()
    ground[row] = line.slice(0, left) + replacement + line.slice(left + span)
  }
  return ground === next.ground ? doc : { ...next, ground }
}

/** Batch a rectangle row by row to keep full-map quarter-grid drags inexpensive. */
export function drawArea(doc: MapDoc, x0: number, y0: number, x1: number, y1: number, divisions: number, mark?: string): MapDoc {
  const next = refineGrid(doc, divisions)
  const n = next.resolution ?? 1
  const span = n / divisions
  const left = Math.min(x0, x1) * span
  const right = (Math.max(x0, x1) + 1) * span
  const top = Math.min(y0, y1) * span
  const bottom = (Math.max(y0, y1) + 1) * span
  const rows = mark ? next.secret ?? Array<string>(next.rows * n).fill('.'.repeat(next.cols * n)) : next.ground
  const lines = rows.slice()
  for (let y = top; y < bottom; y++) {
    const row = [...rows[y]]
    for (let x = left; x < right; x++) {
      const edge = x < left + span || x >= right - span || y < top + span || y >= bottom - span
      if (mark) row[x] = mark
      else if (doc.kind === 'underground' || !edge) row[x] = '.'
      else if (!'dsw'.includes(row[x])) row[x] = '#'
    }
    lines[y] = row.join('')
  }
  if (mark) return { ...next, secret: lines.some(row => row.includes('x')) ? lines : undefined }
  return { ...next, ground: lines }
}
