// The fields the last session owed, settled in turns before the open (E104,
// docs/plans/e104-relaunch-fields-owed.md).
//
// `fields_owed` logs the nodes whose field rows the last session may have
// left as a load of the files would not build them (EA15b part 6). After a
// tag deleted from 45,901 rows at a million blocks, the open's settle of that
// log held the main process 1.8 s in one transaction, before the window. An
// open that owes more than a turn (`OWED_CHUNK` nodes, or a logged tag to
// read in) settles here first: the first turn reads the logged tags in as
// their carriers and settles a chunk, inside the open; the rest go a chunk a
// turn on the main process, each in its own transaction, the window showing
// the opening state between them. The open then finds the log empty.
//
// What the turns keep: the index the session serves is the one a rebuild
// makes (`org-sync/kept-index.test.ts`), since the open waits for the last
// turn. A turn settles a node's rows or leaves it logged, so a stop (a
// switch, a quit) or a failure between turns leaves the rest for the open,
// which settles it inline as it did before. `open-settle.test.ts` holds them.

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { join } from 'node:path'
import type { OpeningProgress } from '@aleph/shared'
import { DB_FILENAME, INDEX_VERSION, openDatabase } from './db/index.js'
import { OWED_CHUNK, expandOwedFields, settleOwedChunk } from './services/tag-fields.js'
import type { JobResult, RunningJob } from './workspace-jobs.js'

/**
 * Whether the index in `dir` owes more than a turn: more than `OWED_CHUNK`
 * logged nodes, or a logged tag or tag node to read in. A read-only look at
 * the log; no for an index made before the log (`all`, settled whole in the
 * open), for one with no log, for one newer than this build, and for any
 * error, which the open meets again and handles.
 */
export function owedWaiting(dir: string): boolean {
  let db: Database
  try {
    db = new Sqlite(join(dir, DB_FILENAME), { readonly: true, fileMustExist: true })
  } catch {
    // why: no index yet, or one the open cannot read; the open handles both.
    return false
  }
  try {
    if ((db.pragma('user_version', { simple: true }) as number) > INDEX_VERSION) return false
    const one = (sql: string, ...args: unknown[]) => db.prepare(sql).pluck().get(...args) as number
    if (one("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'fields_owed'") === 0) return false
    if (one("SELECT EXISTS (SELECT 1 FROM fields_owed WHERE kind = 'all')") === 1) return false
    if (one("SELECT EXISTS (SELECT 1 FROM fields_owed WHERE kind IN ('t', 'x'))") === 1) return true
    return one("SELECT COUNT(*) FROM (SELECT 1 FROM fields_owed WHERE kind = 'b' LIMIT ?)", OWED_CHUNK + 1) > OWED_CHUNK
  } catch {
    // why: a look that fails says nothing is waiting; the open settles what the log holds.
    return false
  } finally {
    db.close()
  }
}

/** The least time between two of the settle's reports, ms: the opening card's count steps no faster. */
const SETTLE_REPORT_MS = 100

/**
 * The turns, started: the first runs now, timed. Null when it settled
 * everything; otherwise the turns still to run, one a turn of the event
 * loop, as a job the session waits for. `stop` closes the connection at
 * once: chunks done stay done, the rest stays logged. A throw opening the
 * index goes to the caller. `progress` hears how many nodes are settled of
 * how many, after the first turn and then at most every `SETTLE_REPORT_MS`
 * (EA15d, the opening card's `settle` phase).
 */
export function startOwedSettle(dir: string, progress: (p: OpeningProgress) => void = () => {}): RunningJob | null {
  const db = openDatabase(dir)
  const started = performance.now()
  let turns = 0
  let longest = 0
  let total = 0
  let reported = -Infinity
  const turn = (first: boolean): boolean => {
    const at = performance.now()
    if (first) {
      expandOwedFields(db)
      total = db.prepare("SELECT COUNT(*) FROM fields_owed WHERE kind = 'b'").pluck().get() as number
    }
    const more = settleOwedChunk(db)
    turns++
    const now = performance.now()
    longest = Math.max(longest, now - at)
    // A turn settles `OWED_CHUNK` of the logged nodes, the last the rest.
    if (more && now - reported >= SETTLE_REPORT_MS) {
      reported = now
      progress({ phase: 'settle', done: Math.min(turns * OWED_CHUNK, total), total, unit: 'nodes' })
    }
    return more
  }
  // A warning's channel, as the lint allows a log: the relaunch probe reads the line.
  const log = () => {
    const ms = Math.round(performance.now() - started)
    console.warn(
      `[startup] the fields the last session owed: ${String(total)} nodes settled in ${String(turns)} turns over ${String(ms)} ms, the longest ${String(Math.round(longest))} ms`,
    )
  }
  let more: boolean
  try {
    more = turn(true)
  } catch (err) {
    db.close()
    throw err
  }
  if (!more) {
    db.close()
    log()
    return null
  }
  let ended = false
  let resolveDone: (result: JobResult) => void = () => {}
  const done = new Promise<JobResult>(resolve => {
    resolveDone = resolve
  })
  const end = (result: JobResult) => {
    ended = true
    db.close()
    resolveDone(result)
  }
  const next = () => {
    if (ended) return
    try {
      if (turn(false)) {
        setImmediate(next)
        return
      }
      log()
      // The answer in a task of its own: the open it sets off runs after the
      // window has had a turn, and the last turn and the open hold the main
      // process apart.
      setImmediate(() => {
        if (!ended) end({ ok: true })
      })
    } catch (err) {
      // why: the failure goes to the session with the result, which logs it and settles the rest in the open.
      end({ ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) })
    }
  }
  setImmediate(next)
  return {
    done,
    stop: () => {
      if (!ended) end({ ok: false, error: 'stopped' })
    },
  }
}
