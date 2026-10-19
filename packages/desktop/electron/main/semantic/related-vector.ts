// A page's vector for Related (RB1, docs/plans/related-blocks.md, §6.3 and
// Miguel's answers of 2026-10-16): its own stored vector plus, for each
// level of its descendants, the mean of theirs, each level weighing `decay`
// times the one above, normalised. A leaf's is its own. No model call: the
// stored vectors already carry each block's parent and grandparent (S1's
// document), so a parent's heading weighs a little more, which RB1's
// evaluation judges.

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
