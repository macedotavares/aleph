// A question's meaning hops (TQ2, docs/plans/trail-queries.md): between a
// block near X and one near Y, close by their rank vectors (RB1's), and tied
// by nothing yet. Each side is the blocks nearest its end through what you
// wrote, per question, with no table (your answer, 2026-10-20). The worker
// scores one side against the other; this keeps the trail's rules: the
// threshold, each block's best few on the other side, nothing already tied.

import { RELATED_CONFIG, TRAIL_CONFIG, type TrailMeaningTunables, present } from '@aleph/shared'
import type { Ctx } from './context.js'
import { subtreeLevels, suggestible } from './related.js'
import { compare, markCrowded, push, type TrailGraph } from './trail-graph.js'
import { nearest, pairKey } from './trail-search.js'

/** How a meaning hop reads, both ways. */
const MEANING_REASON = 'close in meaning'

/** One meaning hop found: two blocks and their cosine. */
export interface MeaningPair {
  a: string
  b: string
  score: number
}

/**
 * Add the question's meaning hops to `graph.meaning`. With no semantic
 * index, or when it fails, there are none. `indexing` says the index is
 * still embedding the workspace, so some may be missing.
 */
export async function addMeaningHops(
  ctx: Ctx,
  graph: TrailGraph,
  from: string,
  to: string,
  tunables: TrailMeaningTunables = TRAIL_CONFIG.meaning,
): Promise<{ indexing: boolean }> {
  const semantic = ctx.semantic
  if (semantic === undefined) return { indexing: false }
  const status = await semantic.status().catch(() => {
    // why: a worker that can't be asked (no model, or it stopped) is not indexing.
    return null
  })
  const indexing = status !== null && (status.indexing || status.indexed < status.total)

  const contentOf = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  const keep = (id: string) => id === from || id === to || suggestible(ctx, id, (contentOf.get(id) as string | undefined) ?? '')
  const left = nearest(graph, from, tunables.side, keep)
  const right = nearest(graph, to, tunables.side, keep)
  const ranked = (ids: string[]) => ids.map((blockId) => ({ blockId, levels: subtreeLevels(ctx, blockId, RELATED_CONFIG.subtreeMaxDepth) }))
  const scores = await semantic.similarity(ranked(left), ranked(right), RELATED_CONFIG.subtreeDecay).catch(() => {
    // why: a worker that can't be asked (no model, or it stopped) scores nothing: the trail goes by links alone.
    return null
  })
  if (scores === null) return { indexing }

  const cost = (score: number) => TRAIL_CONFIG.cost.meaning + tunables.scale * (1 - score)
  for (const { a, b, score } of meaningPairs(graph, left, right, scores, tunables)) {
    push(graph.meaning, a, { to: b, kind: 'meaning', reason: MEANING_REASON, cost: cost(score), score })
    push(graph.meaning, b, { to: a, kind: 'meaning', reason: MEANING_REASON, cost: cost(score), score })
  }
  for (const [id, list] of graph.meaning) {
    list.sort((p, q) => p.cost - q.cost || compare(p.to, q.to))
    markCrowded(graph.crowded, id, list)
  }
  return { indexing }
}

/**
 * The meaning hops between two sides, from their scores row by row
 * (`scores[r * right.length + c]`): a pair at the threshold or above, tied by
 * nothing yet, where each is among the other's `perBlock` best on its side.
 * Each pair once, in the order found; ties go by block id.
 */
export function meaningPairs(
  graph: TrailGraph,
  left: readonly string[],
  right: readonly string[],
  scores: Float32Array,
  tunables: Pick<TrailMeaningTunables, 'threshold' | 'perBlock'> = TRAIL_CONFIG.meaning,
): MeaningPair[] {
  const isTied = tiedPairs(graph)
  const above = (r: number, c: number) => {
    const score = present(scores[r * right.length + c])
    return score >= tunables.threshold && left[r] !== right[c] ? score : null
  }
  const found = new Map<string, MeaningPair>()
  const take = (candidates: Array<{ a: string; b: string; score: number }>) => {
    candidates.sort((p, q) => q.score - p.score || compare(p.b, q.b))
    let taken = 0
    for (const c of candidates) {
      if (taken === tunables.perBlock) break
      if (isTied(c.a, c.b)) continue
      taken++
      const key = pairKey(c.a, c.b)
      if (!found.has(key)) found.set(key, c)
    }
  }
  left.forEach((a, r) => {
    const candidates: MeaningPair[] = []
    right.forEach((b, c) => {
      const score = above(r, c)
      if (score !== null) candidates.push({ a, b, score })
    })
    take(candidates)
  })
  right.forEach((b, c) => {
    const candidates: MeaningPair[] = []
    left.forEach((a, r) => {
      const score = above(r, c)
      if (score !== null) candidates.push({ a: b, b: a, score })
    })
    take(candidates)
  })
  return [...found.values()]
}

/**
 * Whether two blocks are tied already, so a meaning hop between them would
 * say less than what you wrote: a hop of the explicit graph between them, a
 * parent in common, or one above the other.
 */
function tiedPairs(graph: TrailGraph): (a: string, b: string) => boolean {
  const ancestors = new Map<string, Set<string>>()
  const above = (id: string): Set<string> => {
    let set = ancestors.get(id)
    if (set !== undefined) return set
    set = new Set()
    const stack = [id]
    while (stack.length > 0) {
      for (const p of graph.parents.get(present(stack.pop())) ?? []) {
        if (set.has(p)) continue
        set.add(p)
        stack.push(p)
      }
    }
    ancestors.set(id, set)
    return set
  }
  return (a, b) => {
    if ((graph.edges.get(a) ?? []).some((e) => e.to === b)) return true
    const parentsOfB = graph.parents.get(b) ?? []
    if ((graph.parents.get(a) ?? []).some((p) => parentsOfB.includes(p))) return true
    return above(a).has(b) || above(b).has(a)
  }
}
