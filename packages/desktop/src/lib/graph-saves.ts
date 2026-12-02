// What the Graph's window saves of the places it moved, by slot (EA14d,
// parts 3 and 5; E84, docs/plans/e84-graph-drag-saves.md). The main process
// keeps them (`electron/main/services/graph-place-saves.ts`).
//
// - A drag's, the moment its node lands: each its node's own place.
// - A run of the whole graph's: its layout (`whole`).
// - A settle's: the nodes a person placed in it (`hand`, a drop's node and
//   those pushed from under it) are own places, and the rest layout, but a
//   node that holds an own place already. An open's settle, which places the
//   new nodes it found beside placed ones, names no one: its places are
//   layout, as a run's are (the user's answer of 2026-12-02).

import type { GraphPlaces } from '@aleph/shared'

/** How a save takes its places: each its node's own, the layout's, or a settle's, naming the nodes a person placed in it. */
export type SavedAs = 'own' | 'layout' | { hand: ReadonlySet<number> }

/** The nodes an open's settle names as placed by hand: none. */
const NOBODY: ReadonlySet<number> = new Set()

/** How a movement's end saves what moved: a run of the whole graph's as layout, a settle's by who placed it, an open's naming no one. */
export function movementSavedAs(whole: boolean, placedByHand: ReadonlySet<number> | null): SavedAs {
  return whole ? 'layout' : { hand: placedByHand ?? NOBODY }
}

/** The scene's places, by node index, and the change set its shape holds. */
export interface SceneAt {
  seq: number
  slots: ArrayLike<number>
  x: ArrayLike<number>
  y: ArrayLike<number>
}

/** The saves that send `nodes`' places (scene indices) as `as` names, `batch` places at most each. */
export function placesSaved(scene: SceneAt, nodes: readonly number[], as: SavedAs, batch: number): GraphPlaces[] {
  const slotOf = (i: number) => scene.slots[i] ?? -1
  const saves: GraphPlaces[] = []
  for (let at = 0; at < nodes.length; at += batch) {
    const part = nodes.slice(at, at + batch)
    saves.push({
      seq: scene.seq,
      slots: part.map(slotOf),
      x: part.map((i) => scene.x[i] ?? NaN),
      y: part.map((i) => scene.y[i] ?? NaN),
      ...(as === 'layout' ? { whole: true as const } : {}),
      ...(typeof as === 'object' ? { hand: part.filter((i) => as.hand.has(i)).map(slotOf) } : {}),
    })
  }
  return saves
}
