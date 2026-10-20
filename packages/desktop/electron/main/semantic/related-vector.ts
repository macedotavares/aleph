// A page's vector for Related (RB1, docs/plans/related-blocks.md, §6.3 and
// Miguel's answers of 2026-10-16): its own stored vector plus, for each
// level of its descendants, the mean of theirs, each level weighing `decay`
// times the one above, normalised. A leaf's is its own. No model call: the
// stored vectors already carry each block's parent and grandparent (S1's
// document), so a parent's heading weighs a little more, which RB1's
// evaluation judges. A trail's meaning hops (TQ2) score blocks by it too.

/** The rank vector: `own + Σ decay^d · mean(level d)`, as a unit vector. */
export function rankVector(own: Float32Array, levels: ReadonlyArray<ReadonlyArray<Float32Array>>, decay: number): Float32Array {
  const out = Float32Array.from(own)
  let weight = 1
  for (const level of levels) {
    weight *= decay
    if (level.length === 0) continue
    const share = weight / level.length
    for (const v of level) for (let k = 0; k < out.length; k++) out[k]! += share * v[k]!
  }
  let norm = 0
  for (let k = 0; k < out.length; k++) norm += out[k]! * out[k]!
  norm = Math.sqrt(norm)
  if (norm > 0) for (let k = 0; k < out.length; k++) out[k]! /= norm
  return out
}

/** A block to rank: its id, and its rows' ids, a level a list, as `subtreeLevels` reads them. */
export interface RankInput {
  blockId: string
  levels: string[][]
}

/** A block's rank vector from the stored ones, or undefined while it has no vector of its own. */
export function rankOf(get: (blockId: string) => Float32Array | undefined, input: RankInput, decay: number): Float32Array | undefined {
  const own = get(input.blockId)
  if (own === undefined) return undefined
  const stored = input.levels.map((ids) => ids.flatMap((id) => {
    const v = get(id)
    return v === undefined ? [] : [v]
  }))
  return rankVector(own, stored, decay)
}

/**
 * Each row block's cosine with each column block by their rank vectors
 * (TQ2's meaning hops): `scores[r * cols.length + c]`, NaN where either has
 * no vector of its own. A block on both sides is ranked once.
 */
export function scorePairs(
  get: (blockId: string) => Float32Array | undefined,
  rows: readonly RankInput[],
  cols: readonly RankInput[],
  decay: number,
): Float32Array {
  const ranked = new Map<string, Float32Array | undefined>()
  const rank = (input: RankInput) => {
    if (!ranked.has(input.blockId)) ranked.set(input.blockId, rankOf(get, input, decay))
    return ranked.get(input.blockId)
  }
  const colVectors = cols.map(rank)
  const scores = new Float32Array(rows.length * cols.length).fill(Number.NaN)
  rows.forEach((row, r) => {
    const a = rank(row)
    if (a === undefined) return
    colVectors.forEach((b, c) => {
      if (b === undefined) return
      let dot = 0
      for (let k = 0; k < a.length; k++) dot += a[k]! * b[k]!
      scores[r * cols.length + c] = dot
    })
  })
  return scores
}
