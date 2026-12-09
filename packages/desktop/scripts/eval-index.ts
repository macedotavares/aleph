// A workspace's index and vectors for the dev scripts that score search by
// meaning (`related-eval.ts`, `trail-eval.ts`), opened from copies: the
// vector store writes to the file it opens, and nothing of the app's is
// touched. Never bundled.

import { copyFileSync, existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { APP_MODEL } from '@aleph/embeddings'
import type { Ctx } from '../electron/main/services/context.js'
import type { SemanticIndex } from '../electron/main/services/semantic-search.js'
import { rankOf, scorePairs } from '../electron/main/semantic/related-vector.js'
import { VectorIndex, nearest, openVectorStore, type VectorStore } from '../electron/main/semantic/vector-store.js'

export interface EvalIndex {
  /** The folder holding the copies, for the script to remove at its end. */
  scratch: string
  db: Database.Database
  /** The copied vectors' store, which the script closes at its end. */
  store: VectorStore
  index: VectorIndex
  /** Search by meaning over the copied vectors, the context's own. */
  semantic: SemanticIndex
  /** A context the services read through: the copied index, and search by meaning over the copied vectors. */
  ctx: Ctx
}

/**
 * Copies `index.db` and `vectors.db` of the app-data workspace folder, with
 * their write-ahead logs, into a new folder named from `prefix`, and opens
 * them. `related`: whether the semantic index answers Related (its ranking
 * over the vectors) or answers it with nothing.
 */
export function openEvalIndex(workspace: string, prefix: string, { related }: { related: boolean }): EvalIndex {
  const dir = resolve(workspace)
  const scratch = mkdtempSync(join(tmpdir(), prefix))
  for (const name of ['index.db', 'vectors.db']) {
    for (const suffix of ['', '-wal', '-shm']) {
      if (existsSync(join(dir, name + suffix))) copyFileSync(join(dir, name + suffix), join(scratch, name + suffix))
    }
  }
  const db = new Database(join(scratch, 'index.db'), { readonly: true })
  const store = openVectorStore(join(scratch, 'vectors.db'), APP_MODEL)
  const index = new VectorIndex(APP_MODEL.dimensions)
  store.loadInto(index)

  const semantic: SemanticIndex = {
    search: () => Promise.resolve([]),
    pool: () => Promise.resolve([]),
    related: related
      ? (blockId, levels, decay, limit) => {
          const rank = rankOf((id) => index.get(id), { blockId, levels }, decay)
          return Promise.resolve(rank === undefined ? [] : nearest(index, store, rank, limit))
        }
      : () => Promise.resolve([]),
    similarity: (rows, cols, decay) => Promise.resolve(scorePairs((id) => index.get(id), rows, cols, decay)),
    status: () => Promise.resolve({ model: APP_MODEL.id, indexed: index.size, total: index.size, indexing: false, error: null }),
    changed: () => {},
    saved: () => {},
    reopened: () => {},
    stop: () => {},
  }
  return { scratch, db, store, index, semantic, ctx: { db, requestOrgSync: () => {}, semantic } }
}
