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

import { TRAIL_CONFIG, type TrailHop, type TrailHopKind, present } from '@aleph/shared'
import { compare, crowdedKey, hubCost, type TrailGraph } from './trail-graph.js'

/** A path as the search finds it: block ids, X first. */
export interface FoundPath {
  stops: string[]
  hops: TrailHop[]
  cost: number
  /** The paths the same way as it, folded under it (`foldsInto`). */
  alike?: FoundPath[]
}

/** A block's tags as one key, '' for none: what two stops in the same place share. */
export type TagsOf = (id: string) => string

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
    const at = present(heap.pop())
    if (at.cost > (best.get(stateKey(at.node, at.hops)) ?? Infinity)) continue
    const before = settled.get(at.node)
    if (before !== undefined && before <= at.hops) continue
    settled.set(at.node, at.hops)
    if (at.node === to) return pathTo(came, from, to, at)
    if (at.hops === maxHops) continue
    if (at.node !== from && graph.closed.has(at.node)) continue

    const here = stopCost(at.node)
    forEachHop(graph, at.node, at.node === from, opts.meaning ?? true, (next, kind, reason, base, score) => {
      if (next === from || (graph.closed.has(next) && next !== to)) return
      const done = settled.get(next)
      if (done !== undefined && done <= at.hops + 1) return
      const pair = pairKey(at.node, next)
      // What the hop costs as asked; the search pays it with the penalty.
      const plain = base * (walked.has(pair) ? TRAIL_CONFIG.walked : 1) + (here + stopCost(next)) / 2
      const cost = at.cost + plain * (penalty.get(pair) ?? 1)
      const key = stateKey(next, at.hops + 1)
      const old = best.get(key)
      if (old !== undefined && (cost > old || (cost === old && compare(at.node, present(came.get(key)).prev) >= 0))) return
      best.set(key, cost)
      came.set(key, { prev: at.node, prevHops: at.hops, hop: score === undefined ? { kind, reason } : { kind, reason, score }, plain })
      heap.push({ cost, node: next, hops: at.hops + 1 })
    })
  }
  return null
}

/**
 * Each hop out of `node`, at its cost before the stops': its edges, and its
 * meaning hops when `meaning`. A stop passes no path along a relation it has
 * with more than `fanOutCap` blocks; the start of the question (`isStart`)
 * takes any of its own.
 */
function forEachHop(
  graph: TrailGraph,
  node: string,
  isStart: boolean,
  meaning: boolean,
  visit: (to: string, kind: TrailHopKind, reason: string, base: number, score?: number) => void,
): void {
  const passes = (reason: string) => isStart || !graph.crowded.has(crowdedKey(node, reason))
  for (const e of graph.edges.get(node) ?? []) if (passes(e.reason)) visit(e.to, e.kind, e.reason, e.cost)
  if (meaning) for (const e of graph.meaning.get(node) ?? []) if (passes(e.reason)) visit(e.to, e.kind, e.reason, e.cost, e.score)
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
  const done = new Set<string>()
  const heap = new Heap()
  heap.push({ cost: 0, node: from, hops: 0 })
  while (heap.size > 0 && out.length < limit) {
    const at = present(heap.pop())
    if (done.has(at.node)) continue
    done.add(at.node)
    if (keep(at.node)) out.push(at.node)
    if (at.hops >= TRAIL_CONFIG.maxHops - 1) continue
    const here = at.node === from ? 0 : hubCost(graph.degree.get(at.node) ?? 0)
    forEachHop(graph, at.node, at.node === from, false, (next, _kind, _reason, base) => {
      if (done.has(next) || graph.closed.has(next)) return
      const cost = at.cost + base + (here + hubCost(graph.degree.get(next) ?? 0)) / 2
      const old = best.get(next)
      if (old !== undefined && old <= cost) return
      best.set(next, cost)
      heap.push({ cost, node: next, hops: at.hops + 1 })
    })
  }
  return out
}

/**
 * Every block a question from `from` finds a path to by what you wrote
 * (Connect…'s picker, your answer of 2026-10-20): within the hop cap, by the
 * search's own rules, a closed block an end and never passed through.
 */
export function reachable(graph: TrailGraph, from: string): Set<string> {
  const seen = new Set<string>([from])
  let level = [from]
  for (let h = 0; h < TRAIL_CONFIG.maxHops && level.length > 0; h++) {
    const next: string[] = []
    for (const node of level) {
      if (node !== from && graph.closed.has(node)) continue
      forEachHop(graph, node, node === from, false, (to) => {
        if (seen.has(to)) return
        seen.add(to)
        next.push(to)
      })
    }
    level = next
  }
  seen.delete(from)
  return seen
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
    const step = present(came.get(stateKey(node, at)))
    hops.unshift(step.hop)
    cost += step.plain
    node = step.prev
    at = step.prevHops
    stops.unshift(node)
  }
  return { stops, hops, cost }
}

/**
 * The paths for a question, cheapest first, each a way of its own
 * (`tooClose`). A dismissed path (`dismissed`, by its stops joined with a
 * space, TQ3) is found as before and left out of the list, so the ways found
 * before it stay as they were, a near-copy of it stays out as a listed one's
 * would, and the next way takes its place. A path the same way as one found
 * before, its new stops standing where that one's stand (`foldsInto`), is
 * folded under it, cheapest first, and takes no place in the list.
 */
export function findPaths(
  graph: TrailGraph,
  from: string,
  to: string,
  options: { walked?: ReadonlySet<string>; dismissed?: ReadonlySet<string>; tagsOf?: TagsOf } = {},
): FoundPath[] {
  const { walked = new Set<string>(), dismissed = new Set<string>(), tagsOf = () => '' } = options
  const found: FoundPath[] = []
  const listed: FoundPath[] = []
  const penalty = new Map<string, number>()
  // A dismissal asks for one way more, at the cap's own rate.
  const searches = Math.ceil((TRAIL_CONFIG.maxSearches * (TRAIL_CONFIG.results + dismissed.size)) / TRAIL_CONFIG.results)
  for (let i = 0; i < searches && listed.length < TRAIL_CONFIG.results; i++) {
    const path = cheapestPath(graph, from, to, { penalty, walked })
    if (path === null) break
    // A near-copy of a path folded under another is one too.
    if (found.every((f) => !tooClose(f, path) && (f.alike ?? []).every((a) => !tooClose(a, path)))) {
      const into = found.find((f) => foldsInto(f, path, tagsOf))
      if (into !== undefined) {
        if (!dismissed.has(path.stops.join(' '))) (into.alike ??= []).push(path)
      }
      else {
        found.push(path)
        if (!dismissed.has(path.stops.join(' '))) listed.push(path)
      }
    }
    for (let h = 0; h < path.stops.length - 1; h++) {
      const pair = pairKey(present(path.stops[h]), present(path.stops[h + 1]))
      penalty.set(pair, (penalty.get(pair) ?? 1) * TRAIL_CONFIG.diversityPenalty)
    }
  }
  for (const path of listed) path.alike?.sort((a, b) => a.cost - b.cost)
  return listed.sort((a, b) => a.cost - b.cost)
}

/** The same way as `listed`: too few stops of its own between X and Y. */
function tooClose(listed: FoundPath, path: FoundPath): boolean {
  const theirs = new Set(listed.stops.slice(1, -1))
  const mine = path.stops.slice(1, -1)
  if (mine.length === 0) return theirs.size === 0
  const fresh = mine.filter((id) => !theirs.has(id)).length
  return fresh < Math.min(TRAIL_CONFIG.newStops, mine.length)
}

/**
 * The same way as `listed`, though its own stops are new (your answer of
 * 2026-11-14): too few stops of its own once a stop counts as new only when
 * none of `listed`'s stands in its place, with the same tags (one at least),
 * joined to the same neighbours by the same kinds of link (each hop's kind
 * and the field it reads). Four weekly meetings of one project between a
 * person and a dashboard are one way; so are four tasks of one project, or
 * two books by one author.
 */
function foldsInto(listed: FoundPath, path: FoundPath, tagsOf: TagsOf): boolean {
  const theirs = new Set(listed.stops.slice(1, -1))
  const mine = path.stops.slice(1, -1)
  if (mine.length === 0) return false
  const hop = (h: TrailHop | undefined) => (h === undefined ? '' : `${h.kind} ${h.reason}`)
  const inPlace = (i: number): boolean => {
    const other = listed.stops[i]
    if (other === undefined || i >= listed.stops.length - 1) return false
    if (listed.stops[i - 1] !== path.stops[i - 1] || listed.stops[i + 1] !== path.stops[i + 1]) return false
    const tags = tagsOf(present(path.stops[i]))
    if (tags === '' || tags !== tagsOf(other)) return false
    return hop(listed.hops[i - 1]) === hop(path.hops[i - 1]) && hop(listed.hops[i]) === hop(path.hops[i])
  }
  let fresh = 0
  mine.forEach((id, k) => {
    if (!theirs.has(id) && !inPlace(k + 1)) fresh++
  })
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
      if (!before(present(items[i]), present(items[parent]))) break
      ;[items[i], items[parent]] = [present(items[parent]), present(items[i])]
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
        if (l < items.length && before(present(items[l]), present(items[m]))) m = l
        if (r < items.length && before(present(items[r]), present(items[m]))) m = r
        if (m === i) break
        ;[items[i], items[m]] = [present(items[m]), present(items[i])]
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
