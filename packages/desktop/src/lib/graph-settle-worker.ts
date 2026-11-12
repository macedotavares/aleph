// A neighbourhood's settle on a thread of its own (EA14d, lib/graph-settle.ts).
// Each tick's places come back to `onTick`; the last with `done`. Asking
// again ends the settle under way, as does `cancel`.

import { settle, type SettleInput } from './graph-settle.js'

export interface SettleTick {
  x: Float64Array
  y: Float64Array
  done: boolean
  /** How far the settle has come, 0 to 1. */
  progress: number
}

let worker: Worker | null = null
let seq = 0
let listener: ((tick: SettleTick) => void) | null = null

function started(): Worker | null {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return null
  worker = new Worker(new URL('./graph-settle.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<SettleTick & { seq: number }>) => {
    if (event.data.seq !== seq) return
    listener?.(event.data)
  }
  return worker
}

/** Settles `input`, a tick a frame; returns what ends it. */
export function settleAway(input: SettleInput, onTick: (tick: SettleTick) => void): () => void {
  const ask = ++seq
  listener = onTick
  const end = () => {
    if (seq === ask) {
      seq++
      listener = null
    }
  }
  const thread = started()
  if (thread !== null) {
    thread.postMessage({ seq: ask, input })
    return end
  }
  // No threads (tests): the ticks on this one, a frame apart.
  const run = settle(input)
  const next = () => {
    if (seq !== ask) return
    const more = run.tick()
    onTick({ x: run.x.slice(), y: run.y.slice(), done: !more, progress: run.progress() })
    if (more) setTimeout(next, 1000 / 60)
  }
  setTimeout(next, 0)
  return end
}
