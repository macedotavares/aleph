// Related blocks (RB1, docs/plans/related-blocks.md): under a page's
// References, the blocks closest to it in meaning that nothing ties to it
// yet, from semantic search's model and stored vectors.

import type { ReferenceEntry } from './block.js'

/**
 * The tunables, in one place. Starting points, judged by the evaluation
 * script (`scripts/related-eval.ts`), the brief's §12.
 */
export const RELATED_CONFIG = {
  /** The most rows the section lists (fewer, stronger entries: 2026-11-13). */
  limit: 5,
  /** The nearest blocks read before what is tied to the page is left out. */
  candidateK: 50,
  /** A parent's vector takes its descendants this many levels down. */
  subtreeMaxDepth: 3,
  /** Each level's weight against the one above (γ). */
  subtreeDecay: 0.5,
  /** A block with less text of its own than this is no suggestion. */
  minCandidateChars: 12,
  /**
   * The lowest score listed, in the scores of the model the app ships. It was
   * 0.88 with granite-97m, Miguel's choice of 2026-11-16 (docs/plans/
   * related-blocks.md, RB1b): by chance the best unrelated block reached 0.85
   * to 0.88 there. bekko-a25m spreads its scores wider and lower, and 0.55
   * lets as few unrelated rows through (1 pair in 10,000 of short rows).
   * Provisional until `related-eval` runs on evalspace (backlog #2278).
   */
  minScore: 0.55,
  /**
   * A page whose own text and rows hold fewer characters asks for nothing:
   * a few words' vector sits near anything holding them, so a short page's
   * list is noise however near it scores. Set on evalspace with
   * `related-eval --summary` (docs/plans/related-blocks.md, RB1b).
   */
  minQueryChars: 48,
} as const

/** The tunables as numbers, for the evaluation script to try others. */
export type RelatedTunables = { -readonly [K in keyof typeof RELATED_CONFIG]: number }

export interface RelatedBlocks {
  /** The suggestions, nearest first, each at its home placement with its path. */
  entries: ReferenceEntry[]
  /** The semantic index is still embedding the workspace: the list may grow. */
  indexing: boolean
}
