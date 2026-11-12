// A run's data for cosmos.gl off the window's thread (`graph-load-worker.ts`,
// lib/graph-load.ts): 710 to 860 ms of the window's at a million nodes, as
// cosmos.gl built it there.

import { buildLoad, loadBuffers, type LoadInput } from './graph-load.js'

self.onmessage = (event: MessageEvent<{ seq: number; input: LoadInput }>) => {
  const { seq, input } = event.data
  const data = buildLoad(input)
  ;(self as unknown as Worker).postMessage({ seq, data }, loadBuffers(data))
}
