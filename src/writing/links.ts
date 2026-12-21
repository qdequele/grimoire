import type { Book } from './graph'

type Kind = 'scene' | 'npc' | 'doc' | 'fact'
type Pick = { kind: Kind; ids: string[] }
export type Repair = { book: Book } & Pick

/** Visit only structured references in a draft. Never rewrite prose, entity
 * identifiers or unknown extension fields. The caller owns the undo step. */
export function links(book: Book, { kind, ids }: Pick, replace?: string) {
  const deleted = new Set(ids)
  let count = 0
  function list(values?: string[]) {
    if (!values || !values.some((x) => deleted.has(x))) return
    count += values.filter((x) => deleted.has(x)).length
    if (replace) values.splice(0, values.length, ...new Set(values.map((id) => (deleted.has(id) ? replace : id))))
  }
  function single(value: string | undefined, assign: (v: string) => void) {
    if (value && deleted.has(value)) {
      count++
      if (replace) assign(replace)
    }
  }
  const graph = book.investigation
  if (kind === 'fact') {
    for (const c of graph?.clues ?? []) {
      list(c.requires)
      single(c.conclusion, (v) => {
        c.conclusion = v
      })
    }
    return count
  }
  for (const a of book.acts)
    for (const s of a.scenes) {
      if (kind === 'scene') {
        if (deleted.has(s.id)) continue
        list(s.next)
        for (const f of s.flow ?? []) list(f.goto)
      } else if (kind === 'doc') list(s.handouts)
      else {
        list(s.npcs)
        for (const r of [...(s.rolls ?? []), ...(s.flow ?? []).map((f) => f.roll)]) {
          const versus = r?.against
          if (versus)
            single(versus.npc, (v) => {
              versus.npc = v
            })
        }
      }
    }
  if (kind === 'scene') {
    for (const obj of [
      ...(book.handouts ?? []),
      ...(book.items ?? []),
      ...(graph?.places ?? []),
      ...(graph?.clues ?? []),
    ]) {
      single(obj.scene, (v) => {
        obj.scene = v
      })
    }
  }
  return count
}

export function alternatives({ book, kind, ids }: Repair): Array<[string, string]> {
  const sources = {
    scene: book.acts.flatMap((a) => a.scenes),
    doc: book.handouts ?? [],
    npc: (book.npcs ?? []).map((n) => ({ id: n.id, title: n.name })),
    fact: book.investigation?.conclusions ?? [],
  }
  return sources[kind].filter((x) => !ids.includes(x.id)).map((x) => [x.id, x.title])
}
