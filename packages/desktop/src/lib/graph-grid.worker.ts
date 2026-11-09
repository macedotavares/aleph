// The grid of the graph's places off the window's thread (`graph-grid-worker.ts`).

import { buildGrid } from './graph-grid.js'

interface Ask {
  seq: number
  x: Float64Array
  y: Float64Array
  cell: number
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, x, y, cell } = event.data
  const grid = buildGrid(x, y, x.length, cell)
  ;(self as unknown as Worker).postMessage({ seq, grid }, [grid.starts.buffer, grid.members.buffer])
}
