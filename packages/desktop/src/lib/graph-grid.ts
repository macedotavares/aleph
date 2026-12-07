// A grid of the graph's places (docs/plans/ea14-the-graph-at-a-million.md,
// EA14c): each node's index filed under the square cell its place falls in,
// so a point's neighbours are read from the cells around it, in a few
// microseconds at a million nodes, where testing every node took
// milliseconds. Built on a thread of its own (graph-grid-worker.ts) from a
// copy of the places; the layout moves on meanwhile, and a lookup widens by
// how far any node has moved since (`nodeAt`'s `drift`).

export interface PlaceGrid {
  /** A cell's side, in world units. */
  cell: number
  /** The first cell's column and row, and how many there are. */
  ix0: number
  iy0: number
  cols: number
  rows: number
  /** Where each cell's members start in `members`, a cell after the last closing it. */
  starts: Int32Array
  /** Node indices by cell, ascending within each. */
  members: Int32Array
}

/**
 * The grid of `count` places, in cells of side `cell` or wider: wider where
 * a place far from the rest would make more cells than about four a node.
 */
export function buildGrid(x: ArrayLike<number>, y: ArrayLike<number>, count: number, cell: number): PlaceGrid {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < count; i++) {
    const px = Number(x[i])
    const py = Number(y[i])
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }
  if (count === 0) minX = minY = maxX = maxY = 0
  let side = Math.max(cell, 1e-6)
  let ix0: number
  let iy0: number
  let cols: number
  let rows: number
  for (;;) {
    ix0 = Math.floor(minX / side)
    iy0 = Math.floor(minY / side)
    cols = Math.floor(maxX / side) - ix0 + 1
    rows = Math.floor(maxY / side) - iy0 + 1
    if (cols * rows <= 4 * count + 1024) break
    side *= 2
  }
  const cellOf = new Int32Array(count)
  const starts = new Int32Array(cols * rows + 1)
  for (let i = 0; i < count; i++) {
    const c = (Math.floor(Number(y[i]) / side) - iy0) * cols + (Math.floor(Number(x[i]) / side) - ix0)
    cellOf[i] = c
    starts[c + 1] = Number(starts[c + 1]) + 1
  }
  for (let c = 0; c < cols * rows; c++) starts[c + 1] = Number(starts[c + 1]) + Number(starts[c])
  const next = starts.slice(0, cols * rows)
  const members = new Int32Array(count)
  for (let i = 0; i < count; i++) {
    const cell = Number(cellOf[i])
    members[Number(next[cell])] = i
    next[cell] = Number(next[cell]) + 1
  }
  return { cell: side, ix0, iy0, cols, rows, starts, members }
}

/** Calls `visit` with each node filed within `reach` world units of (`wx`, `wy`), cell by cell. */
export function visitNear(grid: PlaceGrid, wx: number, wy: number, reach: number, visit: (i: number) => void): void {
  const c0 = Math.max(0, Math.floor((wx - reach) / grid.cell) - grid.ix0)
  const c1 = Math.min(grid.cols - 1, Math.floor((wx + reach) / grid.cell) - grid.ix0)
  const r0 = Math.max(0, Math.floor((wy - reach) / grid.cell) - grid.iy0)
  const r1 = Math.min(grid.rows - 1, Math.floor((wy + reach) / grid.cell) - grid.iy0)
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = r * grid.cols + c
      for (let m = Number(grid.starts[cell]); m < Number(grid.starts[cell + 1]); m++) visit(Number(grid.members[m]))
    }
  }
}
