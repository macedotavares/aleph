// What the main process and the semantic index's worker say to each other.

import type { SemanticHit, SemanticStatus } from '@aleph/shared'

export type WorkerRequest =
  | { type: 'start'; indexPath: string; vectorsPath: string; modelDir: string; threads: number }
  | { type: 'sync' }
  /** The index file was built again (a reload, LR1): read the new one. */
  | { type: 'reopen' }
  | { type: 'search'; id: number; query: string; limit: number }
  /**
   * The blocks nearest a page (RB1): its stored vector with its
   * descendants', a level a list, as `rankVector` makes it. Answered as a
   * search is.
   */
  | { type: 'related'; id: number; blockId: string; levels: string[][]; decay: number; limit: number }
  | { type: 'status'; id: number }
  | { type: 'stop' }

export type WorkerReply =
  | { type: 'search'; id: number; hits: SemanticHit[] }
  | { type: 'status'; id: number; status: SemanticStatus }
  | { type: 'error'; id: number; message: string }
