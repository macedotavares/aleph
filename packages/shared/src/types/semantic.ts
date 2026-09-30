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
}
