// A run's data built on a thread of its own (graph-load.worker.ts): it lands
// at `onData`. Asking again, or what `loadAway` returns, drops the answer
// under way.

import { buildLoad, type LoadData, type LoadInput } from './graph-load.js'

let worker: Worker | null = null
let seq = 0
let listener: ((data: LoadData) => void) | null = null

function started(): Worker | null {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return null
  try {
    worker = new Worker(new URL('./graph-load.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    // why: a bundle without threads (audit/graph's): on this one.
    return null
  }
  worker.onmessage = (event: MessageEvent<{ seq: number; data: LoadData }>) => {
    if (event.data.seq !== seq) return
    const on = listener
    listener = null
    on?.(event.data.data)
  }
  return worker
}

/**
 * The run's data (`buildLoad`), away from the window; returns what drops it.
 * The input's positions, sizes and links go to the thread (their buffers
 * leave this one) and come back in the answer.
 */
export function loadAway(input: LoadInput, onData: (data: LoadData) => void): () => void {
  const ask = ++seq
  listener = onData
  const drop = () => {
    if (seq === ask) {
      seq++
      listener = null
    }
  }
  const thread = started()
  if (thread !== null) {
    const buffers = new Set([input.positions.buffer, input.sizes.buffer, input.links.buffer, input.pinned.buffer] as ArrayBuffer[])
    thread.postMessage({ seq: ask, input }, [...buffers])
    return drop
  }
  // No threads (tests): on this one, after the call returns.
  setTimeout(() => {
    if (seq === ask) {
      listener = null
      onData(buildLoad(input))
    }
  }, 0)
  return drop
}
