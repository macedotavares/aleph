// Search by meaning (docs/plans/s2-semantic-index.md). A worker process keeps
// a vector for every block the index holds; a search returns the closest.

/** One block a search by meaning brought back. */
export interface SemanticHit {
  blockId: string
  /** Cosine similarity to the query, higher is closer. */
  score: number
}

/** How far the index has got. */
export interface SemanticStatus {
  /** The model's ID; null while no worker runs (no workspace open). */
  model: string | null
  /** Blocks with an up-to-date vector. */
  indexed: number
  /** Blocks the index should hold; 0 until the first pass has counted them. */
  total: number
  /** A pass is embedding what changed. */
  indexing: boolean
  /** The last pass failed, and why; null when it didn't. */
  error: string | null
  /**
   * A whole pass under way (EA9, docs/plans/ea9-semantic-index-by-change.md,
   * §2): a first build, or a check of every vector after a rebuild or a
   * crash; how many blocks it has read of how many, and the seconds left at
   * the last minute's rate, null until it has one.
   */
  pass?: { kind: 'build' | 'check'; done: number; of: number; secondsLeft: number | null }
}

/** A block to rank: its id, and its rows' ids, a level a list, as `subtreeLevels` reads them. */
export interface RankInput {
  blockId: string
  levels: string[][]
}
