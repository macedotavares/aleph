// What the main process and the semantic index's worker say to each other.

import type { SemanticHit, SemanticStatus } from '@aleph/shared'
import type { RankInput } from './related-vector.js'

export type WorkerRequest =
  | { type: 'start'; indexPath: string; vectorsPath: string; modelDir: string; threads: number }
  | { type: 'sync' }
  /** The index file was built again (a reload, LR1): read the new one. */
  | { type: 'reopen' }
  /** A search by meaning; `within` keeps it to those blocks (Connect…'s picker). */
  | { type: 'search'; id: number; query: string; limit: number; within?: string[] }
  /**
   * The blocks nearest a page (RB1): its stored vector with its
   * descendants', a level a list, as `rankVector` makes it. Answered as a
   * search is.
   */
  | { type: 'related'; id: number; blockId: string; levels: string[][]; decay: number; limit: number }
  /**
   * Each row block's cosine with each column block by their rank vectors
   * (TQ2's meaning hops): answered with the scores, row by row.
   */
  | { type: 'similarity'; id: number; rows: RankInput[]; cols: RankInput[]; decay: number }
  | { type: 'status'; id: number }
  | { type: 'stop' }

export type WorkerReply =
  | { type: 'search'; id: number; hits: SemanticHit[] }
  | { type: 'similarity'; id: number; scores: Float32Array }
  | { type: 'status'; id: number; status: SemanticStatus }
  | { type: 'error'; id: number; message: string }
