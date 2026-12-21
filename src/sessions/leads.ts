import type { KeeperStory } from '@/preparation/story'
import { openingScenes, type Graph } from '@/writing/graph'
import type { Session } from './model'

export function sceneRoutes(story: KeeperStory) {
  return openingScenes(story.acts.flatMap((act) => act.scenes))
}

export function leads(graph: Graph, seen: Session['discoveries'] = {}, routes?: ReadonlySet<string>) {
  const found = (id: string) => seen[id] === 'found' || seen[id] === 'shared'
  const facts = new Set(graph.clues.filter((c) => !c.decoy && found(c.id)).map((c) => c.conclusion))
  return graph.clues.map(
    (clue) =>
      ({
        clue,
        status: found(clue.id)
          ? seen[clue.id]
          : routes && !routes.has(clue.scene)
            ? 'detached'
            : clue.requires.every((id) => facts.has(id))
              ? 'available'
              : 'hidden',
      }) as const,
  )
}
