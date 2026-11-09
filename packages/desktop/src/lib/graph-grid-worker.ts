// The grid of the graph's places built on a thread of its own (EA14c,
// docs/plans/ea14-the-graph-at-a-million.md): at a million nodes a build
// takes milliseconds the window's frames keep, and the layout rebuilds it as
// it moves the nodes.

import { buildGrid, type PlaceGrid } from './graph-grid.js'

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, (grid: PlaceGrid) => void>()

function started(): Worker | null {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return null
  worker = new Worker(new URL('./graph-grid.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<{ seq: number; grid: PlaceGrid }>) => {
    const done = waiting.get(event.data.seq)
    waiting.delete(event.data.seq)
    done?.(event.data.grid)
  }
  return worker
}

/** `buildGrid` of these places, off the window's thread where it can be; `x` and `y` go with it. */
export function buildGridAway(x: Float64Array, y: Float64Array, cell: number): Promise<PlaceGrid> {
  const thread = started()
  if (thread === null) return Promise.resolve(buildGrid(x, y, x.length, cell))
  const ask = ++seq
  return new Promise(resolve => {
    waiting.set(ask, resolve)
    thread.postMessage({ seq: ask, x, y, cell }, [x.buffer, y.buffer])
  })
}
