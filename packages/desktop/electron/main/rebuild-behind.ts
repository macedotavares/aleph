// The rebuild behind the window (EA11,
// docs/plans/ea11-a-reload-that-takes-what-changed.md, §2; your answer of
// 2026-10-28). An index another version of the load built serves as it is,
// and a worker thread (`./rebuild-worker.ts`) builds a fresh one from the
// files beside it. The session then brings the fresh one up to the files by
// heading and swaps it in (`workspace-session.ts`).

import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { DB_FILENAME } from './db/index.js'
import { buildIndex, readLocalState, NO_LOCAL_STATE } from './open-workspace.js'
import { loadFiles } from './org-sync/load-files.js'

/** What the worker builds: the files as they read at its start, into `name` beside the index in `dir`. */
export interface RebuildJob {
  dir: string
  name: string
  text: string
  trash: string
  /** The zone the files' times read in, the serving index's (docs/plans/home-time-zone.md). */
  zone: string
}

export type Rebuilt = { ok: true } | { ok: false; error: string }

export interface RebuildBehind {
  done: Promise<Rebuilt>
  /** At a quit or a switch: the worker goes, and what it built with it. */
  stop(): void
}

export type StartRebuild = (job: RebuildJob) => RebuildBehind

/**
 * The build itself: what a load can't rebuild read off the kept index, which
 * a read-only connection reads beside the session's (WAL), and the files
 * loaded into a fresh index carrying it.
 */
export function buildBehind(job: RebuildJob): void {
  const kept = new Sqlite(join(job.dir, DB_FILENAME), { readonly: true, fileMustExist: true })
  let local
  try {
    local = readLocalState(kept) ?? NO_LOCAL_STATE
  } finally {
    kept.close()
  }
  buildIndex(job.dir, job.name, job.text, (db, content) => loadFiles(db, content, { zone: job.zone, trash: job.trash }), local)
}

/** The worker thread that builds, at `workerPath` beside the main process's code. */
export function startRebuildWorker(workerPath: string): StartRebuild {
  return job => {
    const worker = new Worker(workerPath, { workerData: job })
    let settle: (result: Rebuilt) => void = () => {}
    const done = new Promise<Rebuilt>(resolve => {
      settle = result => {
        settle = () => {}
        resolve(result)
      }
    })
    worker.once('message', (result: Rebuilt) => settle(result))
    worker.once('error', err => settle({ ok: false, error: err.stack ?? err.message }))
    worker.once('exit', code => settle({ ok: false, error: `the worker stopped (${code})` }))
    return { done, stop: () => void worker.terminate() }
  }
}

/** The same build in this thread, a turn of the event loop later: tests, which have no worker. */
export const rebuildHere: StartRebuild = job => {
  let stopped = false
  const done = new Promise<Rebuilt>(resolve =>
    setImmediate(() => {
      if (stopped) return resolve({ ok: false, error: 'stopped' })
      try {
        buildBehind(job)
        resolve({ ok: true })
      } catch (err) {
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) })
      }
    }),
  )
  return { done, stop: () => void (stopped = true) }
}
