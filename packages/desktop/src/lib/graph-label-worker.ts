// The graph's label placement on a thread of its own, for a layout in motion
// and a region too large to place in a frame: placed every few hundred
// milliseconds while it settles, at 2,500 nodes it held the window a third
// of a second each time, and the dots moved in jumps (your report,
// 2026-11-09). A placement asked here answers a few frames later, and the
// frames between are drawn.

import type { LabelSite } from './graph-labels.js'
import { labelNeeds, labelZooms } from './graph-labels.js'

/** Each site's zoom (`labelZooms`), and the sites whose labels it has yet to read (`labelNeeds`). */
export interface LabelPlacement {
  zooms: Float64Array
  needs: ArrayLike<number>
}

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, (placed: LabelPlacement) => void>()

function started(): Worker | null {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return null
  worker = new Worker(new URL('./graph-labels.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<{ seq: number; zooms: Float64Array; needs: Int32Array }>) => {
    const done = waiting.get(event.data.seq)
    waiting.delete(event.data.seq)
    done?.({ zooms: event.data.zooms, needs: event.data.needs })
  }
  return worker
}

/** A placement and the labels it needs read by `zoom`, worked out off the window's thread where it can be. */
export function labelPlacementAway(
  sites: readonly LabelSite[],
  floor: number,
  targets: Uint8Array,
  known: Uint8Array,
  zoom: number,
): Promise<LabelPlacement> {
  const thread = started()
  if (thread === null) {
    return Promise.resolve({ zooms: labelZooms(sites, floor, targets), needs: labelNeeds(sites, known, floor, targets, zoom) })
  }
  const packed = new Float64Array(sites.length * 5)
  sites.forEach((s, i) => packed.set([s.x, s.y, s.r, s.width, s.lines], i * 5))
  const ask = ++seq
  return new Promise(resolve => {
    waiting.set(ask, resolve)
    thread.postMessage({ seq: ask, sites: packed, floor, targets, known, zoom }, [packed.buffer, targets.buffer, known.buffer])
  })
}
