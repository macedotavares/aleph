// The first layout's levels on a thread of its own (graph-levels.worker.ts):
// the order lands at `onLevels`. Asking again, or what `levelsAway` returns,
// drops the answer under way.

import { layoutLevels, type LayoutLevels } from './graph-levels.js'

let worker: Worker | null = null
let seq = 0
let listener: ((levels: LayoutLevels) => void) | null = null

function started(): Worker | null {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return null
  worker = new Worker(new URL('./graph-levels.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<{ seq: number; levels: LayoutLevels }>) => {
    if (event.data.seq !== seq) return
    const on = listener
    listener = null
    on?.(event.data.levels)
  }
  return worker
}

/** The levels of the shown nodes (`layoutLevels`), away from the window; returns what drops them. */
export function levelsAway(
  shown: Uint8Array,
  firstNeighbour: Int32Array,
  neighbours: Int32Array,
  onLevels: (levels: LayoutLevels) => void,
): () => void {
  const ask = ++seq
  listener = onLevels
  const drop = () => {
    if (seq === ask) {
      seq++
      listener = null
    }
  }
  const thread = started()
  if (thread !== null) {
    thread.postMessage({ seq: ask, shown, firstNeighbour, neighbours })
    return drop
  }
  // No threads (tests): on this one, after the call returns.
  setTimeout(() => {
    if (seq === ask) {
      listener = null
      onLevels(layoutLevels(shown, firstNeighbour, neighbours))
    }
  }, 0)
  return drop
}
