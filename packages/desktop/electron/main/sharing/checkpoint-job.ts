// The job that cuts a large shared node's checkpoint, in the jobs process
// (docs/plans/shared-node.md, D28 and step 6; `checkpoint-away.ts` is the
// main process's side, which says why and what the snapshot covers).
//
// It reads the node's store over a connection of its own, brings the
// document to the point the main process noted when it asked, and leaves the
// snapshot in the node's folder, staged and renamed into place:
//
//   shared/<the node's block id>/checkpoint.snapshot
//
// It is handed no key: the main process seals and sends what it wrote.

import { BucketStore } from '../document/store.js'
import { writeStaged } from '../identity/store.js'
import { documentPath } from './node-store.js'
import type { DocumentPoint } from './shared-document.js'

/** The snapshot's file in the node's folder, from its cut to its answer. */
export const CHECKPOINT_FILE = 'checkpoint.snapshot'

export interface CheckpointJob {
  kind: 'checkpoint'
  /** The node's folder in app data. */
  dir: string
  /** The document's point the snapshot is cut at, which the node's store held when the job was asked for. */
  at: DocumentPoint
}

export interface CheckpointCut {
  /** For the log: the snapshot's bytes, and the job's own time in ms. */
  bytes: number
  ms: number
}

/** Cuts the snapshot of the node's document as it stood at `job.at`, and leaves it in the node's folder. */
export function runCheckpointJob(job: CheckpointJob): CheckpointCut {
  const began = performance.now()
  const store = new BucketStore(documentPath(job.dir), 0n, 1)
  try {
    const held = store.load(0)
    // The main process may have saved more since it asked: the snapshot is the document at the point it noted.
    const doc = held.cmpWithFrontiers(job.at) === 0 ? held : held.forkAt(job.at)
    try {
      const snapshot = doc.export({ mode: 'snapshot' })
      writeStaged(job.dir, CHECKPOINT_FILE, snapshot)
      return { bytes: snapshot.length, ms: performance.now() - began }
    } finally {
      if (doc !== held) doc.free()
      held.free()
    }
  } finally {
    store.close()
  }
}
