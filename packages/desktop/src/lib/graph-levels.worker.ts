// The first layout's levels off the window's thread (`graph-levels-worker.ts`,
// lib/graph-levels.ts): 120 to 400 ms at a million nodes.

import { layoutLevels } from './graph-levels.js'

interface Ask {
  seq: number
  shown: Uint8Array
  firstNeighbour: Int32Array
  neighbours: Int32Array
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, shown, firstNeighbour, neighbours } = event.data
  const levels = layoutLevels(shown, firstNeighbour, neighbours)
  ;(self as unknown as Worker).postMessage({ seq, levels }, [levels.order.buffer, levels.rank.buffer, levels.parent.buffer])
}
