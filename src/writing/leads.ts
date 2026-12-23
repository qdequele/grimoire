import type { KeeperStory } from '@/preparation/story'
import { openingScenes, type Graph } from './graph'

export function sceneRoutes(story: KeeperStory) {
  return openingScenes(story.acts.flatMap((act) => act.scenes))
}

/** Where each clue stands: reachable now, behind a conclusion still missing, or in a scene no route leads to. */
export function leads(graph: Graph, routes?: ReadonlySet<string>) {
  return graph.clues.map((clue) => ({
    clue,
    status: routes && !routes.has(clue.scene) ? 'detached' : clue.requires.length ? 'hidden' : 'available',
  }) as const)
}
