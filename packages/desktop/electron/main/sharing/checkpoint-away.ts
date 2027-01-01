// A large node's checkpoint, cut in the jobs process
// (docs/plans/shared-node.md, D28, and step 6: past 500 rows a node's
// whole-document work runs in the jobs process).
//
// A checkpoint is the whole document as one snapshot, written when the
// records since the last pass 5,000 or 2 MiB (`node-send.ts`). Exported in
// the main process it holds it for as long as the document is large, and a
// document built in that process held it 210 to 500 ms at 10,000 rows. Past
// `BIG_NODE_ROWS` rows the main process asks for it here: it saves the
// document, notes the record the checkpoint will cover and the document's
// point then, and goes on taking and sending records while the job reads the
// node's store over a connection of its own, brings the document to that
// point and leaves its snapshot in the node's folder (`checkpoint-job.ts`):
//
//   shared/<the node's block id>/checkpoint.snapshot   the snapshot, until it is sent
//
// The main process seals and sends it at its next pass, since the job is
// handed no key. A snapshot covers the records up to the one noted, whatever
// came after: the relay takes a checkpoint that covers fewer records than it
// holds. A job that fails writes no checkpoint in this run, and the records
// stay. A stop midway leaves at most the file, which the next start removes.

import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { RunningJob, WorkspaceJobs } from '../workspace-jobs.js'
import { CHECKPOINT_FILE } from './checkpoint-job.js'
import type { DocumentPoint } from './shared-document.js'

/** What a checkpoint covers: the relay's last record the document held when its snapshot was asked for, and what the records since the last checkpoint counted then. */
export interface Covered {
  covers: number
  /** That record's mark, as the relay drew it. */
  mark: string | null
  since: { records: number; bytes: number }
}

/** A node's checkpoint while the jobs process cuts it, and once it is cut, until it is sent. */
export class CheckpointAway {
  private running: RunningJob | null = null
  private asked: Covered | null = null
  private cut = false

  constructor(private readonly dir: string) {
    // A stop between the job's end and the checkpoint's answer left a snapshot nothing says the cover of.
    this.remove()
  }

  private remove(): void {
    rmSync(join(this.dir, CHECKPOINT_FILE), { force: true })
    rmSync(join(this.dir, `${CHECKPOINT_FILE}.writing`), { force: true })
  }

  /** Whether the jobs process is cutting a snapshot now. */
  get making(): boolean {
    return this.running !== null
  }

  /**
   * Asks the jobs process for the snapshot of the document at `at`, which
   * will cover `covered`. `then` hears whether it was cut, unless `drop` let
   * it go first.
   */
  begin(jobs: WorkspaceJobs, at: DocumentPoint, covered: Covered, then: (cut: boolean) => void): void {
    this.drop()
    const running = jobs.run({ kind: 'checkpoint', dir: this.dir, at })
    this.running = running
    this.asked = covered
    void running.done.then((result) => {
      if (this.running !== running) return
      this.running = null
      this.cut = result.ok
      if (!result.ok) this.asked = null
      then(result.ok)
    })
  }

  /** The snapshot the jobs process cut, with what it covers; null while there is none. */
  take(): (Covered & { snapshot: Uint8Array }) | null {
    if (!this.cut || this.asked === null) return null
    try {
      return { ...this.asked, snapshot: new Uint8Array(readFileSync(join(this.dir, CHECKPOINT_FILE))) }
    } catch {
      // why: a snapshot that is gone or can't be read is none, and the next checkpoint due asks for another.
      this.drop()
      return null
    }
  }

  /** Lets go of the snapshot, cut or still being cut: it was sent, another member's checkpoint came, or the node stops. */
  drop(): void {
    const running = this.running
    this.running = null
    this.asked = null
    this.cut = false
    running?.stop()
    this.remove()
  }
}
