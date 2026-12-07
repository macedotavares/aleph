// The first layout in levels (EA14d, part 4; docs/plans/ea14-the-graph-at-a-million.md).
//
// A workspace's first layout of a large graph lays out a summary first: its
// best-connected nodes and the nodes that join them, a few thousand, in about
// a second. Each level after takes about eight times as many nodes, each
// starting beside the nodes it links to that are already placed, and a short
// run settles the whole level. The shape shows within seconds at every size,
// and the last level's run, the one that costs what the whole graph costs,
// starts from a layout nearly done, so it takes a third of a first layout's
// steps.
//
// The order: best-connected first, each node found from a node already
// taken (its parent), so every level is joined as the graph is. A component
// the walk can't reach starts from its own best-connected node once the walk
// runs dry. Pure, for tests; the window computes it once a first layout.

/** The levels a first layout takes. */
export interface LayoutLevels {
  /** The shown nodes, by scene index, in the order the levels take them. */
  order: Int32Array
  /** Each node's place in `order`, -1 for a node not shown. */
  rank: Int32Array
  /** Each node's parent, the shown neighbour it was found from; -1 for a component's first node or a node not shown. */
  parent: Int32Array
  /** Level k lays out `order` up to `ends[k]`; the last is every shown node. */
  ends: number[]
}

/** The nodes the first level takes, and how many times as many each level after takes. */
const LEVEL_FIRST = 2_000
const LEVEL_RATIO = 8

/**
 * The levels of the shown nodes (`shown[i]` 1), from each node's neighbours
 * (`neighbours` from `firstNeighbour[i]` up to `firstNeighbour[i + 1]`).
 * Ties go to the lower index.
 */
export function layoutLevels(
  shown: Uint8Array,
  firstNeighbour: Int32Array,
  neighbours: Int32Array,
  first = LEVEL_FIRST,
  ratio = LEVEL_RATIO,
): LayoutLevels {
  const n = shown.length
  // Each node's shown links.
  const degree = new Int32Array(n)
  let total = 0
  let most = 0
  for (let i = 0; i < n; i++) {
    if (shown[i] === 0) continue
    total++
    let d = 0
    for (let k = Number(firstNeighbour[i]); k < Number(firstNeighbour[i + 1]); k++) if (shown[Number(neighbours[k])] !== 0 && neighbours[k] !== i) d++
    degree[i] = d
    if (d > most) most = d
  }
  // The shown nodes by links, most first (a counting sort): where each
  // component's walk starts.
  const count = new Int32Array(most + 2)
  for (let i = 0; i < n; i++) if (shown[i] !== 0) count[most - Number(degree[i]) + 1] = Number(count[most - Number(degree[i]) + 1]) + 1
  for (let d = 1; d < count.length; d++) count[d] = Number(count[d]) + Number(count[d - 1])
  const byDegree = new Int32Array(total)
  for (let i = 0; i < n; i++) {
    if (shown[i] === 0) continue
    const slot = most - Number(degree[i])
    byDegree[Number(count[slot])] = i
    count[slot] = Number(count[slot]) + 1
  }

  const order = new Int32Array(total)
  const rank = new Int32Array(n).fill(-1)
  const parent = new Int32Array(n).fill(-1)
  const seen = new Uint8Array(n)
  // A max-heap of found nodes by links, the lower index first among equals.
  const heap = new Int32Array(total)
  let size = 0
  const above = (a: number, b: number) => Number(degree[a]) > Number(degree[b]) || (degree[a] === degree[b] && a < b)
  const push = (i: number) => {
    let at = size++
    while (at > 0) {
      const up = (at - 1) >> 1
      if (!above(i, Number(heap[up]))) break
      heap[at] = Number(heap[up])
      at = up
    }
    heap[at] = i
  }
  const pop = (): number => {
    const top = Number(heap[0])
    const last = Number(heap[--size])
    let at = 0
    for (;;) {
      const l = 2 * at + 1
      if (l >= size) break
      const r = l + 1
      const child = r < size && above(Number(heap[r]), Number(heap[l])) ? r : l
      if (!above(Number(heap[child]), last)) break
      heap[at] = Number(heap[child])
      at = child
    }
    if (size > 0) heap[at] = last
    return top
  }

  let taken = 0
  let next = 0
  while (taken < total) {
    if (size === 0) {
      while (seen[Number(byDegree[next])] !== 0) next++
      const root = Number(byDegree[next])
      seen[root] = 1
      push(root)
    }
    const i = pop()
    rank[i] = taken
    order[taken++] = i
    for (let k = Number(firstNeighbour[i]); k < Number(firstNeighbour[i + 1]); k++) {
      const j = Number(neighbours[k])
      if (seen[j] !== 0 || shown[j] === 0) continue
      seen[j] = 1
      parent[j] = i
      push(j)
    }
  }

  return { order, rank, parent, ends: levelEnds(total, first, ratio) }
}

/**
 * Where each level ends: `first`, then `ratio` times as many each level,
 * then every node. A last level less than twice the one before it takes that
 * one's place: a level that adds a few nodes costs a run of the whole.
 */
export function levelEnds(total: number, first = LEVEL_FIRST, ratio = LEVEL_RATIO): number[] {
  const ends: number[] = []
  for (let end = first; end < total; end *= ratio) ends.push(end)
  while (ends.length > 0 && total < 2 * Number(ends[ends.length - 1])) ends.pop()
  ends.push(total)
  return ends
}

/**
 * Where a level's new nodes start: each, in the levels' order, at the middle
 * of its neighbours already placed (those of the levels before, and those
 * of this level placed before it), within `spread` of it by its hash. A node
 * with none placed, a component's first, starts on a ring just outside what
 * the levels before placed, where the repulsion would push it anyway; the
 * first node of all at the origin. Writes `x` and `y` for `order[from]` up
 * to `order[to]`; `hashOf(i)` is any 32 bits fixed for the node.
 */
export function placeLevel(
  levels: LayoutLevels,
  from: number,
  to: number,
  firstNeighbour: Int32Array,
  neighbours: Int32Array,
  x: Float64Array,
  y: Float64Array,
  spread: number,
  hashOf: (i: number) => number,
): void {
  const { order, rank } = levels
  // What the levels before placed: its middle and its reach.
  let cx = 0
  let cy = 0
  let reach = 0
  if (from > 0) {
    for (let k = 0; k < from; k++) {
      cx += Number(x[Number(order[k])])
      cy += Number(y[Number(order[k])])
    }
    cx /= from
    cy /= from
    for (let k = 0; k < from; k++) reach = Math.max(reach, Math.hypot(Number(x[Number(order[k])]) - cx, Number(y[Number(order[k])]) - cy))
  }
  // The shape's reach once this level spreads: its area grows with its nodes.
  const ring = from > 0 ? reach * Math.sqrt(to / from) : spread * Math.sqrt(to)
  for (let k = from; k < to; k++) {
    const i = Number(order[k])
    let sx = 0
    let sy = 0
    let c = 0
    for (let e = Number(firstNeighbour[i]); e < Number(firstNeighbour[i + 1]); e++) {
      const j = Number(neighbours[e])
      const r = Number(rank[j])
      if (r < 0 || r >= k) continue
      sx += Number(x[j])
      sy += Number(y[j])
      c++
    }
    const h = hashOf(i) >>> 0
    const angle = ((h & 0xffff) / 0xffff) * Math.PI * 2
    const far = (h >>> 16) / 0xffff
    if (c === 0) {
      const r = k === 0 ? 0 : ring * (1 + 0.25 * far)
      x[i] = cx + Math.cos(angle) * r
      y[i] = cy + Math.sin(angle) * r
      continue
    }
    const r = Math.sqrt(far) * spread
    x[i] = sx / c + Math.cos(angle) * r
    y[i] = sy / c + Math.sin(angle) * r
  }
}
