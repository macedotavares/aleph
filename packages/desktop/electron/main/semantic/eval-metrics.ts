// Scoring for S1's evaluation, as `showoff.queries.json`'s notes define it:
// recall@k and MRR over the grade-2 blocks, grade 1 neutral, trap@5 as a
// diagnostic, and any copy of an answer counted as a hit (answered
// 2026-09-30, docs/plans/s1-semantic-evaluation.md).

export interface EvalQuery {
  id: string
  query: string
  lang: string
  category: string
  needsParent: boolean
  needsFields: boolean
  /** Each grade-2 block, as the set of blocks that count for it: itself and its copies. */
  answers: Array<Set<string>>
  traps: Set<string>
}

export interface QueryScore {
  id: string
  recall5: number
  recall10: number
  /** 1 / rank of the first hit; 0 when no answer is ranked. */
  rr: number
  /** A trap ranked above the first hit, inside the top 5. */
  trapAbove: boolean
  /** Rank of the first hit, 1-based; null when none is ranked. */
  firstHit: number | null
}

export function scoreQuery(q: EvalQuery, ranked: readonly string[]): QueryScore {
  const rankOf = new Map<string, number>()
  ranked.forEach((id, i) => { if (!rankOf.has(id)) rankOf.set(id, i + 1) })
  const best = (copies: Set<string>) => {
    let r = Infinity
    for (const id of copies) r = Math.min(r, rankOf.get(id) ?? Infinity)
    return r
  }
  const ranks = q.answers.map(best)
  const first = Math.min(...ranks)
  const found = (k: number) => ranks.filter((r) => r <= k).length / q.answers.length
  let trapAbove = false
  for (let i = 0; i < Math.min(5, ranked.length); i++) {
    if (i + 1 >= first) break
    if (q.traps.has(ranked[i]!)) { trapAbove = true; break }
  }
  return {
    id: q.id,
    recall5: found(5),
    recall10: found(10),
    rr: Number.isFinite(first) ? 1 / first : 0,
    trapAbove,
    firstHit: Number.isFinite(first) ? first : null,
  }
}

export interface Summary {
  n: number
  recall5: number
  recall10: number
  mrr: number
  trap5: number
}

export function summarize(scores: readonly QueryScore[]): Summary {
  const n = scores.length
  const mean = (f: (s: QueryScore) => number) => (n === 0 ? 0 : scores.reduce((a, s) => a + f(s), 0) / n)
  return {
    n,
    recall5: mean((s) => s.recall5),
    recall10: mean((s) => s.recall10),
    mrr: mean((s) => s.rr),
    trap5: mean((s) => (s.trapAbove ? 1 : 0)),
  }
}

/** Reciprocal rank fusion of ranked lists of IDs, each list with its weight (1 by default). */
export function fuse(lists: ReadonlyArray<readonly string[]>, k = 60, weights: readonly number[] = []): string[] {
  const score = new Map<string, number>()
  const firstSeen = new Map<string, number>()
  let order = 0
  for (const [l, list] of lists.entries()) {
    const w = weights[l] ?? 1
    list.forEach((id, i) => {
      score.set(id, (score.get(id) ?? 0) + w / (k + i + 1))
      if (!firstSeen.has(id)) firstSeen.set(id, order++)
    })
  }
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)! || firstSeen.get(a)! - firstSeen.get(b)!)
}
