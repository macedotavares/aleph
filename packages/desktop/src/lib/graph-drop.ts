// What a drop in the Graph loosens (E84, docs/plans/e84-graph-drag-saves.md).
//
// A node let go where it was dragged frees its neighbourhood for a short
// settle: its neighbours nearly free, their neighbours anchored softly to
// where they stood, and whatever lies under the drop, so collision pushes it
// out from under. The nodes under the drop are also what the drop placed by
// hand, with the node dragged: their places are saved as their own, and the
// other nodes the settle moves keep theirs as layout (`GraphView.tsx`).

/** The nodes' places, by index, and how many there are. */
export interface DropPoints {
  x: ArrayLike<number>
  y: ArrayLike<number>
  count: number
}

/** The disc a drop reaches: its centre, and how far from it a node counts as under it. */
export interface DropDisc {
  x: number
  y: number
  reach: number
}

/** The graph a drop lands in: its places, which nodes are hidden, and each node's neighbours. */
export interface DropGraph extends DropPoints {
  hidden: (i: number) => boolean
  eachNeighbour: (i: number, visit: (j: number) => void) => void
}

/** How hard a freed node is drawn back to where it stood, by its hops from the node dropped. */
const ANCHOR_BY_HOP = [0.1, 0.8] as const
/** The same for a node under the drop. */
const ANCHOR_LOOSENED = 0.8

/** Every node within the disc, its edge included, that `skip` doesn't name: how many follows the disc, whatever the graph's size. */
export function nodesUnder(points: DropPoints, disc: DropDisc, skip: (i: number) => boolean): number[] {
  const under: number[] = []
  const reach = disc.reach * disc.reach
  for (let i = 0; i < points.count; i++) {
    const dx = (points.x[i] ?? NaN) - disc.x
    const dy = (points.y[i] ?? NaN) - disc.y
    if (dx * dx + dy * dy <= reach && !skip(i)) under.push(i)
  }
  return under
}

/**
 * The nodes a drop of `from` frees, `most` at most, each with how hard it's
 * drawn back to where it stood, and the nodes under the drop. One already
 * freed keeps its anchor, and a hidden one holds.
 */
export function loosenedBy(graph: DropGraph, from: number, disc: DropDisc, most: number): { freed: Map<number, number>; under: number[] } {
  const freed = new Map<number, number>()
  const free = (i: number, k: number) => {
    if (i === from || freed.has(i) || freed.size >= most || graph.hidden(i)) return
    freed.set(i, k)
  }
  const seen = new Set([from])
  let ring = [from]
  for (const anchor of ANCHOR_BY_HOP) {
    const next: number[] = []
    for (const i of ring) {
      graph.eachNeighbour(i, (j) => {
        if (seen.has(j)) return
        seen.add(j)
        next.push(j)
        free(j, anchor)
      })
    }
    ring = next
  }
  // What lies under the drop, so collision can push it out.
  const under = nodesUnder(graph, disc, (i) => i === from || graph.hidden(i))
  for (const i of under) free(i, ANCHOR_LOOSENED)
  return { freed, under }
}
