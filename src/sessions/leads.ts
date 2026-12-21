import type { Graph } from '@/writing/graph'
import type { Session } from './model'

export function leads(graph: Graph, seen: Session['discoveries'] = {}) {
  const found = (id: string) => seen[id] === 'found' || seen[id] === 'shared'
  const facts = new Set(graph.clues.filter((c) => !c.decoy && found(c.id)).map((c) => c.conclusion))
  return graph.clues.map(
    (clue) =>
      ({
        clue,
        status: found(clue.id)
          ? seen[clue.id]
          : clue.requires.every((id) => facts.has(id))
            ? 'available'
            : 'hidden',
      }) as const,
  )
}
