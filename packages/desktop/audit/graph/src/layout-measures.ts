// What makes a layout readable, measured (EA14d, part 1d; your answer of
// 2026-11-11): discs not covered, a node's linked neighbours near it, tag
// groups apart, far-out nodes the loosely linked ones, link lengths even.
// In the world, each node at its own radius (GraphView's nodeRadius).
import { radius, type Graph } from './common.js'

/** What the switches show: the nodes, and the links between shown nodes, as pairs. */
export interface Shown {
  node: Uint8Array
  links: Int32Array
}

export interface Measures {
  nodes: number
  /** Share of nodes another disc covers by more than a tenth of the smaller's radius, %. */
  covered: number
  /** Of a node's linked neighbours, the share among its as many nearest nodes, mean. */
  neighboursNear: number
  /** Tagged blocks' silhouette by tag: −1 mixed, 0 touching, 1 apart. */
  groupsApart: number | null
  /** Nodes past twice the median distance from the centre, %, and their links against all's. */
  farOut: number
  farOutLinks: number
  allLinks: number
  /** Link lengths' spread (standard deviation over mean): lower is more even. */
  linkSpread: number
  /** The layout's width, world units. */
  width: number
}

/**
 * `sample`: past this many nodes, neighbours near reads that many nodes'
 * nearest at random, and groups apart a sample of each group's (EA14d,
 * part 4: the whole of either is a pass over every pair).
 */
export function measure(g: Graph, x: ArrayLike<number>, y: ArrayLike<number>, shown: Shown, sample = Infinity): Measures {
  const ids: number[] = []
  for (let i = 0; i < g.n; i++) if (shown.node[i]) ids.push(i)
  const n = ids.length
  const nb = new Map<number, Set<number>>()
  for (const i of ids) nb.set(i, new Set())
  for (let e = 0; e < shown.links.length; e += 2) {
    const a = shown.links[e]!, b = shown.links[e + 1]!
    nb.get(a)?.add(b)
    nb.get(b)?.add(a)
  }
  // Covered: a grid of cells twice the largest radius.
  let most = 0
  for (const i of ids) most = Math.max(most, radius(g, i))
  const cell = 2 * most
  const grid = new Map<string, number[]>()
  for (const i of ids) {
    const key = `${Math.floor(x[i]! / cell)},${Math.floor(y[i]! / cell)}`
    const list = grid.get(key)
    if (list) list.push(i)
    else grid.set(key, [i])
  }
  const covered = new Set<number>()
  for (const i of ids) {
    const cx = Math.floor(x[i]! / cell), cy = Math.floor(y[i]! / cell)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (j <= i) continue
          const ri = radius(g, i), rj = radius(g, j)
          if (Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!) < ri + rj - 0.1 * Math.min(ri, rj)) {
            covered.add(i)
            covered.add(j)
          }
        }
      }
    }
  }
  // Neighbours near.
  let npSum = 0, npCount = 0
  const dist = new Float64Array(n)
  const order = new Int32Array(n)
  let rs = 12345
  const rand = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296)
  if (n > sample) {
    // A node's d nearest by a max-heap of d: one pass over every node.
    const heapD = new Float64Array(201)
    const heapI = new Int32Array(201)
    for (let s = 0; s < sample; s++) {
      const i = ids[Math.floor(rand() * n)]!
      const links = nb.get(i)!
      const d = links.size
      if (d === 0 || d > 200) continue
      let size = 0
      for (let b = 0; b < n; b++) {
        const j = ids[b]!
        if (j === i) continue
        const dd = (x[i]! - x[j]!) ** 2 + (y[i]! - y[j]!) ** 2
        if (size < d) {
          let at = size++
          while (at > 0) { const up = (at - 1) >> 1; if (heapD[up]! >= dd) break; heapD[at] = heapD[up]!; heapI[at] = heapI[up]!; at = up }
          heapD[at] = dd; heapI[at] = j
        } else if (dd < heapD[0]!) {
          let at = 0
          for (;;) {
            const l = 2 * at + 1
            if (l >= size) break
            const r = l + 1
            const c = r < size && heapD[r]! > heapD[l]! ? r : l
            if (heapD[c]! <= dd) break
            heapD[at] = heapD[c]!; heapI[at] = heapI[c]!; at = c
          }
          heapD[at] = dd; heapI[at] = j
        }
      }
      let hit = 0
      for (let k = 0; k < size; k++) if (links.has(heapI[k]!)) hit++
      npSum += hit / d
      npCount++
    }
  }
  for (let a = 0; a < (n > sample ? 0 : n); a++) {
    const i = ids[a]!
    const links = nb.get(i)!
    const d = links.size
    if (d === 0 || d > 200) continue
    for (let b = 0; b < n; b++) {
      const j = ids[b]!
      dist[b] = j === i ? Infinity : Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!)
      order[b] = b
    }
    const nearest = Array.from(order).sort((p, q) => dist[p]! - dist[q]!).slice(0, d)
    let hit = 0
    for (const b of nearest) if (links.has(ids[b]!)) hit++
    npSum += hit / d
    npCount++
  }
  // Tag groups apart.
  const groups = new Map<number, number[]>()
  for (const i of ids) {
    if (g.kind[i] !== 0 || g.tag[i]! < 0) continue
    const list = groups.get(g.tag[i]!)
    if (list) list.push(i)
    else groups.set(g.tag[i]!, [i])
  }
  for (const [t, list] of groups) if (list.length < 5) groups.delete(t)
  if (n > sample) {
    for (const [t, list] of groups) {
      if (list.length <= 1000) continue
      const kept: number[] = []
      for (let k = 0; k < 1000; k++) kept.push(list[Math.floor(rand() * list.length)]!)
      groups.set(t, kept)
    }
  }
  const meanDist = (i: number, list: number[]) => {
    let s = 0, c = 0
    for (const j of list) if (j !== i) { s += Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!); c++ }
    return c === 0 ? 0 : s / c
  }
  let silSum = 0, silCount = 0
  if (groups.size >= 2) {
    for (const [t, list] of groups) {
      for (const i of list.slice(0, 150)) {
        const a = meanDist(i, list)
        let b = Infinity
        for (const [u, other] of groups) if (u !== t) b = Math.min(b, meanDist(i, other))
        silSum += (b - a) / Math.max(a, b)
        silCount++
      }
    }
  }
  // Far out.
  let cx = 0, cy = 0
  for (const i of ids) { cx += x[i]!; cy += y[i]! }
  cx /= n; cy /= n
  const rad = ids.map(i => Math.hypot(x[i]! - cx, y[i]! - cy))
  const median = [...rad].sort((p, q) => p - q)[Math.floor(n / 2)]!
  let far = 0, farLinks = 0, allLinks = 0
  ids.forEach((i, a) => {
    allLinks += nb.get(i)!.size
    if (rad[a]! > 2 * median) { far++; farLinks += nb.get(i)!.size }
  })
  // Link lengths.
  const lens: number[] = []
  for (let e = 0; e < shown.links.length; e += 2) {
    const a = shown.links[e]!, b = shown.links[e + 1]!
    lens.push(Math.hypot(x[a]! - x[b]!, y[a]! - y[b]!))
  }
  const mean = lens.reduce((s, v) => s + v, 0) / Math.max(1, lens.length)
  const sd = Math.sqrt(lens.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, lens.length))
  let x0 = Infinity, x1 = -Infinity
  for (const i of ids) { x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!) }
  const r2 = (v: number) => Math.round(v * 1000) / 1000
  return {
    nodes: n,
    covered: r2((100 * covered.size) / n),
    neighboursNear: r2(npSum / Math.max(1, npCount)),
    groupsApart: silCount === 0 ? null : r2(silSum / silCount),
    farOut: r2((100 * far) / n),
    farOutLinks: r2(farLinks / Math.max(1, far)),
    allLinks: r2(allLinks / n),
    linkSpread: r2(sd / Math.max(1e-9, mean)),
    width: Math.round(x1 - x0),
  }
}
