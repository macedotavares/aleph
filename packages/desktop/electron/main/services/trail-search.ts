// "Connect X to Y" (TQ1, docs/plans/trail-queries.md, The search): the
// cheapest paths between two blocks over the trail graph, within the hop
// cap, a few that differ, the same answer each time for the same graph.
//
// One search finds the cheapest path of at most `maxHops` hops: Dijkstra
// over (block, hops so far), so a cheaper path that takes too many hops
// never hides one within the cap. A stop in the middle adds its hub cost,
// half on each of its two hops, so X and Y pay none. The next search pays
// more for every hop the paths found so far took, which sends it another
// way; the k cheapest paths would be near-copies of each other.

import { TRAIL_CONFIG, type ReferenceEntry, type TrailAnswer, type TrailHop, type TrailHopKind } from '@aleph/shared'
import { getBlockRows } from './blocks.js'
import type { Ctx } from './context.js'
import { buildAncestorPaths, pathParentId } from './placements.js'
import { compare, hubCost, readTrailGraph, tagHopCost, type TrailGraph } from './trail-graph.js'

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
    const relax = (next: string, kind: TrailHopKind, reason: string, base: number): void => {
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
      came.set(key, { prev: at.node, prevHops: at.hops, hop: { kind, reason }, plain })
      heap.push({ cost, node: next, hops: at.hops + 1 })
    }
    for (const e of graph.edges.get(at.node) ?? []) relax(e.to, e.kind, e.reason, e.cost)
    // Two hops through one tag say no more than one: the tag's other blocks
    // are a hop from where the first started.
    const arrived = came.get(stateKey(at.node, at.hops))?.hop
    for (const tag of graph.tagsOf.get(at.node) ?? []) {
      if (arrived?.kind === 'tag' && arrived.reason === `both #${tag}`) continue
      const members = graph.members.get(tag) ?? []
      const base = tagHopCost(members.length)
      for (const other of members) if (other !== at.node) relax(other, 'tag', `both #${tag}`, base)
    }
  }
  return null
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

/** The hops walked lately: one page after another in the activity log. */
export function walkedHops(ctx: Ctx): Set<string> {
  const views = ctx.activity?.recentViews(TRAIL_CONFIG.walkedViews) ?? []
  const out = new Set<string>()
  for (let i = 0; i + 1 < views.length; i++) {
    const a = views[i]!.block
    const b = views[i + 1]!.block
    if (a !== b) out.add(pairKey(a, b))
  }
  return out
}

/** "Connect X to Y": the paths between two blocks, each stop at its home placement with its path. */
export function getTrailAnswer(ctx: Ctx, from: string, to: string): TrailAnswer {
  if (from === to) return { from, to, paths: [], none: 'same' }
  const found = findPaths(readTrailGraph(ctx), from, to, walkedHops(ctx))
  if (found.length === 0) return { from, to, paths: [], none: 'no-path' }

  const rows = getBlockRows(ctx, [...new Set(found.flatMap((p) => p.stops))])
  const starts = new Map<string, string | null>()
  for (const [id, row] of rows) starts.set(id, pathParentId(ctx, id, row.placement.parentId))
  const ancestors = buildAncestorPaths(ctx, [...starts.values()])
  const entryOf = (id: string): ReferenceEntry | null => {
    const row = rows.get(id)
    if (row === undefined) return null
    const start = starts.get(id)
    return {
      block: row.block,
      placement: row.placement,
      placementCount: row.placementCount,
      referenceCount: row.referenceCount,
      ancestors: start === null || start === undefined ? [] : (ancestors.get(start) ?? []),
    }
  }
  const paths = found.flatMap((p) => {
    const stops = p.stops.map(entryOf)
    return stops.every((s): s is ReferenceEntry => s !== null) ? [{ stops, hops: p.hops, cost: p.cost }] : []
  })
  return paths.length === 0 ? { from, to, paths, none: 'no-path' } : { from, to, paths }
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
