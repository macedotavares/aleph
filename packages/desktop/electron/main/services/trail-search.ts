// "Connect X to Y" (TQ1, docs/plans/trail-queries.md, The search): the
// cheapest paths between two blocks over the trail graph, within the hop
// cap, a few that differ, the same answer each time for the same graph.
//
// One search finds the cheapest path of at most `maxHops` hops: Dijkstra
// over (block, hops so far), so a cheaper path that takes too many hops
// never hides one within the cap. A stop in the middle adds its hub cost,
// half on each of its two hops, so X and Y pay none. The next search pays
// more for every hop the paths found so far took, which sends it another
// way; the k cheapest paths would be near-copies of each other. Meaning
// hops (TQ2, `trail-meaning.ts`) are hops as any other, and a search can
// leave them out. The question itself is `trail-answer.ts`.

import { TRAIL_CONFIG, type TrailHop, type TrailHopKind } from '@aleph/shared'
import { compare, hubCost, tagHopCost, type TrailGraph } from './trail-graph.js'

/** A path as the search finds it: block ids, X first. */
export interface FoundPath {
  stops: string[]
  hops: TrailHop[]
  cost: number
}

export interface SearchOptions {
  /** Each hop's cost multiplier, by `pairKey`: the paths found before. */
  penalty?: ReadonlyMap<string, number>
  /** The hops walked lately, by `pairKey`. */
  walked?: ReadonlySet<string>
  maxHops?: number
  /** False leaves the meaning hops out. */
  meaning?: boolean
}

/** The key of a hop between two blocks, whichever way it goes. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a} ${b}` : `${b} ${a}`
}

interface Label {
  cost: number
  node: string
  hops: number
}

/** The cheapest path from `from` to `to` within the hop cap, or null. */
export function cheapestPath(graph: TrailGraph, from: string, to: string, opts: SearchOptions = {}): FoundPath | null {
  const maxHops = opts.maxHops ?? TRAIL_CONFIG.maxHops
  const penalty = opts.penalty ?? new Map<string, number>()
  const walked = opts.walked ?? new Set<string>()
  if (from === to) return null
  const stopCost = (id: string): number => (id === from || id === to ? 0 : hubCost(graph.degree.get(id) ?? 0))

  const best = new Map<string, number>()
  const came = new Map<string, Step>()
  // The fewest hops each block was settled at; one settled at fewer hops
  // was settled cheaper too, so a later label of it at more hops loses.
  const settled = new Map<string, number>()
  const heap = new Heap()
  best.set(stateKey(from, 0), 0)
  heap.push({ cost: 0, node: from, hops: 0 })

  while (heap.size > 0) {
    const at = heap.pop()!
    if (at.cost > (best.get(stateKey(at.node, at.hops)) ?? Infinity)) continue
    const before = settled.get(at.node)
    if (before !== undefined && before <= at.hops) continue
    settled.set(at.node, at.hops)
    if (at.node === to) return pathTo(came, from, to, at)
    if (at.hops === maxHops) continue
    if (at.node !== from && graph.closed.has(at.node)) continue

    const here = stopCost(at.node)
    const arrived = came.get(stateKey(at.node, at.hops))?.hop
    forEachHop(graph, at.node, arrived, opts.meaning ?? true, (next, kind, reason, base, score) => {
      if (next === from || (graph.closed.has(next) && next !== to)) return
      const done = settled.get(next)
      if (done !== undefined && done <= at.hops + 1) return
      const pair = pairKey(at.node, next)
      // What the hop costs as asked; the search pays it with the penalty.
      const plain = base * (walked.has(pair) ? TRAIL_CONFIG.walked : 1) + (here + stopCost(next)) / 2
      const cost = at.cost + plain * (penalty.get(pair) ?? 1)
      const key = stateKey(next, at.hops + 1)
      const old = best.get(key)
      if (old !== undefined && (cost > old || (cost === old && compare(at.node, came.get(key)!.prev) >= 0))) return
      best.set(key, cost)
      came.set(key, { prev: at.node, prevHops: at.hops, hop: score === undefined ? { kind, reason } : { kind, reason, score }, plain })
      heap.push({ cost, node: next, hops: at.hops + 1 })
    })
  }
  return null
}

/**
 * Each hop out of `node`, at its cost before the stops': its edges, its
 * meaning hops when `meaning`, and the blocks its tags share. Two hops
 * through one tag say no more than one, so a block reached through a tag
 * takes no hop through it again.
 */
function forEachHop(
  graph: TrailGraph,
  node: string,
  arrived: TrailHop | undefined,
  meaning: boolean,
  visit: (to: string, kind: TrailHopKind, reason: string, base: number, score?: number) => void,
): void {
  for (const e of graph.edges.get(node) ?? []) visit(e.to, e.kind, e.reason, e.cost)
  if (meaning) for (const e of graph.meaning.get(node) ?? []) visit(e.to, e.kind, e.reason, e.cost, e.score)
  for (const tag of graph.tagsOf.get(node) ?? []) {
    if (arrived?.kind === 'tag' && arrived.reason === `both #${tag}`) continue
    const members = graph.members.get(tag) ?? []
    const base = tagHopCost(members.length)
    for (const other of members) if (other !== node) visit(other, 'tag', `both #${tag}`, base)
  }
}

/**
 * The blocks nearest `from` through what you wrote, nearest first, `from`
 * among them: a meaning hop's side (TQ2). The cost is what a path pays to
 * reach each, its stops' hub costs included, never through a closed block,
 * within one hop fewer than the cap so a meaning hop still fits after it.
 * Only the blocks `keep` takes count towards `limit`; the others are passed
 * through all the same.
 */
export function nearest(graph: TrailGraph, from: string, limit: number, keep: (id: string) => boolean = () => true): string[] {
  const out: string[] = []
  const best = new Map<string, number>([[from, 0]])
  const arrivedBy = new Map<string, TrailHop>()
  const done = new Set<string>()
  const heap = new Heap()
  heap.push({ cost: 0, node: from, hops: 0 })
  while (heap.size > 0 && out.length < limit) {
    const at = heap.pop()!
    if (done.has(at.node)) continue
    done.add(at.node)
    if (keep(at.node)) out.push(at.node)
    if (at.hops >= TRAIL_CONFIG.maxHops - 1) continue
    const here = at.node === from ? 0 : hubCost(graph.degree.get(at.node) ?? 0)
    forEachHop(graph, at.node, arrivedBy.get(at.node), false, (next, kind, reason, base) => {
      if (done.has(next) || graph.closed.has(next)) return
      const cost = at.cost + base + (here + hubCost(graph.degree.get(next) ?? 0)) / 2
      const old = best.get(next)
      if (old !== undefined && old <= cost) return
      best.set(next, cost)
      arrivedBy.set(next, { kind, reason })
      heap.push({ cost, node: next, hops: at.hops + 1 })
    })
  }
  return out
}

/** How the search reached a label: from where, by which hop, at what plain cost. */
interface Step {
  prev: string
  prevHops: number
  hop: TrailHop
  plain: number
}

/** The path to `end`, its cost without the penalties. */
function pathTo(came: Map<string, Step>, from: string, to: string, end: Label): FoundPath {
  const stops = [to]
  const hops: TrailHop[] = []
  let cost = 0
  let node = to
  let at = end.hops
  while (node !== from || at !== 0) {
    const step = came.get(stateKey(node, at))!
    hops.unshift(step.hop)
    cost += step.plain
    node = step.prev
    at = step.prevHops
    stops.unshift(node)
  }
  return { stops, hops, cost }
}

/** The paths for a question, cheapest first, each a way of its own (`tooClose`). */
export function findPaths(graph: TrailGraph, from: string, to: string, walked: ReadonlySet<string> = new Set()): FoundPath[] {
  const found: FoundPath[] = []
  const penalty = new Map<string, number>()
  for (let i = 0; i < TRAIL_CONFIG.maxSearches && found.length < TRAIL_CONFIG.results; i++) {
    const path = cheapestPath(graph, from, to, { penalty, walked })
    if (path === null) break
    if (found.every((f) => !tooClose(f, path))) found.push(path)
    for (let h = 0; h < path.stops.length - 1; h++) {
      const pair = pairKey(path.stops[h]!, path.stops[h + 1]!)
      penalty.set(pair, (penalty.get(pair) ?? 1) * TRAIL_CONFIG.diversityPenalty)
    }
  }
  return found.sort((a, b) => a.cost - b.cost)
}

/** The same way as `listed`: too few stops of its own between X and Y. */
function tooClose(listed: FoundPath, path: FoundPath): boolean {
  const theirs = new Set(listed.stops.slice(1, -1))
  const mine = path.stops.slice(1, -1)
  if (mine.length === 0) return theirs.size === 0
  const fresh = mine.filter((id) => !theirs.has(id)).length
  return fresh < Math.min(TRAIL_CONFIG.newStops, mine.length)
}

function stateKey(node: string, hops: number): string {
  return `${node} ${hops}`
}

/** A binary heap of labels: the cheapest first, then by block id, then the fewest hops. */
class Heap {
  private items: Label[] = []

  get size(): number {
    return this.items.length
  }

  push(label: Label): void {
    const items = this.items
    items.push(label)
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!before(items[i]!, items[parent]!)) break
      ;[items[i], items[parent]] = [items[parent]!, items[i]!]
      i = parent
    }
  }

  pop(): Label | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length > 0 && last !== undefined) {
      items[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < items.length && before(items[l]!, items[m]!)) m = l
        if (r < items.length && before(items[r]!, items[m]!)) m = r
        if (m === i) break
        ;[items[i], items[m]] = [items[m]!, items[i]!]
        i = m
      }
    }
    return top
  }
}

function before(a: Label, b: Label): boolean {
  if (a.cost !== b.cost) return a.cost < b.cost
  const byId = compare(a.node, b.node)
  if (byId !== 0) return byId < 0
  return a.hops < b.hops
}
