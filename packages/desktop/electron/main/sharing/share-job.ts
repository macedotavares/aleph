// A large node's document, built in the jobs process
// (docs/plans/shared-node.md, step 6: past 500 rows the build and the first
// checkpoint run in the jobs process on the long-write line).
//
// Built in the main process, a node of 5,000 rows held it 1.8 s and one of
// 10,000 3.1 to 5.4 s: reading the rows, writing them as Loro operations
// (about 73 a row), and exporting them for the relay. Here the job reads the
// rows over a read-only connection of its own, writes the document into the
// node's store, records each text as written, cuts the operations into the
// records the relay takes and keeps the snapshot for the first checkpoint
// (`seed-cut.ts`). Sealing and signing stay in the main process, which holds
// the keys: the job is handed none, and nothing of the node's text crosses
// between the processes.
//
// The share is one large write (`share.ts`): the main process moved the
// node's home in a transaction it holds open while this job runs, and commits
// once the job answered. This connection therefore reads the index as it
// stood before the move, which changed no row the build reads: the move
// writes the node's place under the Shared node, its filing in the Library
// and `shared_blocks`. The blocks that table names for the node come in the
// job's description. A job that stops midway leaves a folder the main
// process removes, and an index that never shared the node.

import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import type { OpeningProgress, SignedProfile } from '@aleph/shared'
import { DB_FILENAME } from '../db/index.js'
import { documentPath, nodeDir } from './node-store.js'
import { keepBuilt } from './projection.js'
import { seedRowsOf } from './rows.js'
import { writeSeedCut } from './seed-cut.js'
import { openSharedDocument } from './shared-document.js'

export interface ShareJob {
  kind: 'share'
  /** The workspace's index folder in app data. */
  dir: string
  /** The shared node's block id. */
  node: string
  /** The blocks the node's file writes, as the move named them in the transaction the main process holds open. */
  blocks: string[]
  /** The Loro peer the rows are written as, which the main process named as this computer's own before the job began. */
  peer: string
  /** The owner's signed profile card. */
  card: SignedProfile
  /** The most bytes of operations one record carries. */
  most: number
}

export interface SharedAway {
  /** The rows the document holds. */
  rows: number
  /** The records the operations were cut into. */
  spans: number
  /** For the log: the cut's bytes, and the job's own times in ms. */
  bytes: number
  ms: { read: number; seed: number; keep: number; cut: number }
}

/** How much of the job each part is, of its rows' count: the read, the write of the operations, and the keep and the cut together. */
const PARTS = { read: 0.2, seed: 0.6 }

export function runShareJob(job: ShareJob, onProgress: (progress: OpeningProgress) => void): SharedAway {
  const total = job.blocks.length
  const tell = (share: number): void => {
    onProgress({ phase: 'share', done: Math.min(total, Math.floor(total * share)), total })
  }
  const part =
    (from: number, size: number) =>
    (done: number, of: number = total) => {
      tell(from + size * (of === 0 ? 1 : done / of))
    }
  const start = performance.now()
  const db = new Sqlite(join(job.dir, DB_FILENAME), { readonly: true, fileMustExist: true })
  let rows: ReturnType<typeof seedRowsOf>
  try {
    // One read transaction: the rows as the index stood at one moment.
    rows = db.transaction(() => seedRowsOf(db, job.node, job.blocks, part(0, PARTS.read)))()
  } finally {
    db.close()
  }
  const read = performance.now()
  const dir = nodeDir(job.dir, job.node)
  const document = openSharedDocument(documentPath(dir), BigInt(job.peer))
  try {
    if (document.rows().length > 0) throw new Error('The node’s document holds rows already.')
    document.seed(rows, job.card, part(PARTS.read, PARTS.seed))
    const seeded = performance.now()
    keepBuilt(document, rows)
    const kept = performance.now()
    const tail = PARTS.read + PARTS.seed
    const cut = writeSeedCut(dir, document, job.most, part(tail, 1 - tail))
    const ms = { read: read - start, seed: seeded - read, keep: kept - seeded, cut: performance.now() - kept }
    return { rows: rows.length, spans: cut.spans, bytes: cut.bytes, ms }
  } finally {
    document.closeWhole()
  }
}
