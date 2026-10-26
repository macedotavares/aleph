// What the main process and the semantic index's worker say to each other.

import type { SemanticHit, SemanticStatus } from '@aleph/shared'
import type { RankInput } from './related-vector.js'

/**
 * What the writes since the last pass named that a document reads (EA9,
 * docs/plans/ea9-semantic-index-by-change.md, §1), gathered from the change
 * sets by the main process and sent once the saves settle.
 */
export interface SemanticChanges {
  /** Blocks whose own document may have changed: their row, places, tags or fields, rows begun or emptied under them. */
  blocks: string[]
  /** Blocks whose text or kind changed: the rows one and two levels under them read their label, and a value naming them its text. */
  renamed: string[]
  /** Blocks whose places changed: the rows one level under them read their parent. */
  moved: string[]
  /** Parents whose child lists changed: a move's old parent and its new. */
  lists: string[]
}

export type WorkerRequest =
  /** `rebuilt`: the open built the index again from the file, so every vector is checked. */
  | { type: 'start'; indexPath: string; vectorsPath: string; modelDir: string; threads: number; rebuilt: boolean }
  /**
   * Out of macOS's background band, or back in (your answer of 2026-10-26):
   * lifted while the Mac is on power and has had no input for two minutes.
   */
  | { type: 'band'; lifted: boolean }
  /** What changed since the last; the worker keeps it in `vectors.db` before it reads anything. */
  | { type: 'sync'; changes: SemanticChanges }
  /** The index file was built again (a reload, LR1): read the new one. */
  | { type: 'reopen' }
  /**
   * A search by meaning; `within` keeps it to those blocks (Connect…'s
   * picker). `kept`: a search node's clause, whose pool the worker keeps and
   * names when a pass changes it (EA9).
   */
  | { type: 'search'; id: number; query: string; limit: number; within?: string[]; kept?: boolean }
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
  /** Unasked: a whole pass began or ended, while which the main process watches for you being away. */
  | { type: 'whole'; running: boolean }
  /**
   * Unasked: a pass, or a slice of a whole one, ended; the pages whose Related
   * and the clauses (by their text) whose pool its vectors could have changed.
   */
  | { type: 'passed'; related: string[]; queries: string[] }
  | { type: 'search'; id: number; hits: SemanticHit[] }
  | { type: 'similarity'; id: number; scores: Float32Array }
  | { type: 'status'; id: number; status: SemanticStatus }
  | { type: 'error'; id: number; message: string }
