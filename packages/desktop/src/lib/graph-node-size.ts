// A Graph node's size from its links (your Inbox and answers of 2026-11-15):
// each doubling of a node's links adds the same step, about 7px, so the whole
// range reads, from a node with one link to a hub with hundreds; untagged
// nodes take the same curve as tagged ones. In evalspace a node with one link
// draws at 9px, Marta (24 links) at 34, Ximena (47) at 41 and Phase 1 (721)
// at 68, where a square root capped at 28px drew the last two alike.

/** Px a doubling of links adds: 10 × ln 2. */
const STEP = 10
/** The radius a node with no links would take on the curve; the floor lifts it. */
const BASE = 2
/** No node smaller: a dot you can hover. */
export const NODE_R_MIN = 4
/** No node larger: a hub of about 12,000 links. */
export const NODE_R_MAX = 96
/**
 * The largest radius before this curve, 28px. The finish's grid keeps its
 * cells at this size, and a node past it scans further (`graph-settle.ts`).
 */
export const NODE_R_ORDINARY = 28

/** A node's radius in world units, before the size slider, from its number of links. */
export function nodeRadiusFor(links: number): number {
  const r = BASE + STEP * Math.log1p(Math.max(0, links))
  return Math.min(NODE_R_MAX, Math.max(NODE_R_MIN, r))
}
