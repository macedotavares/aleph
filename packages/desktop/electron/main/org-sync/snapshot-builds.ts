// Where the phone's snapshot is built and written (EA12b,
// docs/plans/ea12-the-folder-of-org-files.md, §3; your answer of 2026-10-29:
// a thread of its own). It was built on the main process from the writer's
// model of the whole workspace, 0.7 s at 100,000 blocks after each pause;
// the writer keeps no such model now. The thread (`../snapshot-worker.ts`)
// reads the index through a connection of its own, builds the snapshot, and
// holds it while the main process runs its search nodes, then writes it with
// their results. The main process holds nothing of it.
//
// A thread that dies is started again a few times a session; past that, the
// snapshot is built on the main process, as it is in the tests.

import { Worker } from 'node:worker_threads'
import type { Database } from 'better-sqlite3'
import type { GraphSnapshot, SnapshotFilter } from '@aleph/shared'
import { readOrgFileState } from '../org-file-state.js'
import { loadSerializeData } from './serialize-data.js'
import { buildSnapshot, filteredListsOf, snapshotLimit, snapshotStopped, withResults, writeSnapshot, writeSnapshotStopped } from './snapshot.js'

/** A snapshot built: its search nodes, which the main process runs, and the file its index names. */
export interface SnapshotBuilt {
  searchNodes: string[]
  /** Its filtered lists, whose filters the main process runs too (docs/plans/view-filter.md). */
  filteredLists: string[]
  orgSha256: string
  /** Past the limit (EA15b part 13): nothing was built, and the write writes the marker. */
  stopped?: { blocks: number; limit: number }
}

/** What the main process asks of the thread. */
export type SnapshotRequest =
  | { type: 'build'; id: number }
  | { type: 'write'; id: number; results: Array<[string, string[]]>; sha: string; siteIcons: Record<string, string>; filters: Array<[string, SnapshotFilter]> }
  /** The index was built again, under the same path. */
  | { type: 'reopen' }

export interface SnapshotReply {
  id: number
  built?: SnapshotBuilt | null
  written?: boolean
  error?: string
}

export interface SnapshotBuilds {
  /** Build the snapshot from the index as the last save left it; null with no record, or a write since. */
  build(): Promise<SnapshotBuilt | null>
  /** Write the snapshot last built, its search nodes holding `results` and its lists `filters`, run on the file `sha`, with the sites' icons. */
  write(
    results: ReadonlyMap<string, readonly string[]>,
    sha: string,
    siteIcons: Readonly<Record<string, string>>,
    filters?: ReadonlyMap<string, SnapshotFilter>,
  ): Promise<void>
  /** The index was built again. */
  reopened(): void
  stop(): void
}

/** The snapshot built from one read of an index, held until it is written. */
export class SnapshotBuilder {
  private built: GraphSnapshot | null = null
  /** The filtered lists of the snapshot built last: a filter run for another list is left out. */
  private filtered = new Set<string>()
  /** The last build passed the limit: its write writes the marker. */
  private stopped: { blocks: number; limit: number } | null = null

  constructor(
    private readonly folder: string,
    private readonly limit: number = snapshotLimit(),
  ) {}

  /**
   * The snapshot of what `db` holds, in one read: null when the index has
   * no record of the files, or holds a write the files don't, which the
   * next save's snapshot takes. Past the limit (EA15b part 13, E86) nothing
   * is built: the blocks are counted first.
   */
  build(db: Database): SnapshotBuilt | null {
    let filteredLists: string[] = []
    let stopped: { blocks: number; limit: number } | null = null
    let sha = ''
    this.built = db.transaction(() => {
      const record = readOrgFileState(db)
      if (record?.dirty !== false) return null
      stopped = snapshotStopped(db, this.limit)
      if (stopped !== null) {
        sha = record.sha256
        return null
      }
      const built = buildSnapshot({ db, requestOrgSync: () => {} }, loadSerializeData(db))
      if (built !== null) filteredLists = filteredListsOf(db, built)
      return built
    })()
    this.filtered = new Set(filteredLists)
    this.stopped = stopped
    if (stopped !== null) return { searchNodes: [], filteredLists: [], orgSha256: sha, stopped }
    if (this.built === null) return null
    return {
      searchNodes: Object.entries(this.built.nodes).flatMap(([id, node]) => (node.kind === 'search' ? [id] : [])),
      filteredLists,
      orgSha256: this.built.orgSha256,
    }
  }

  /** The snapshot built last, written with `results` and the sites' icons; nothing without one. */
  write(
    results: ReadonlyMap<string, readonly string[]>,
    sha: string,
    siteIcons: Readonly<Record<string, string>> = {},
    filters: ReadonlyMap<string, SnapshotFilter> = new Map(),
  ): void {
    if (this.stopped !== null) {
      writeSnapshotStopped(this.folder, this.stopped)
      this.stopped = null
      return
    }
    const snapshot = this.built
    this.built = null
    if (snapshot === null) return
    const written = withResults(snapshot, results, sha, filters, this.filtered)
    if (Object.keys(siteIcons).length > 0) written.siteIcons = { ...siteIcons }
    writeSnapshot(this.folder, written)
  }
}

/** The snapshot built on the main process: the tests', and a session's past its thread's restarts. */
export function snapshotsHere(folder: string, db: () => Database | null): SnapshotBuilds {
  const builder = new SnapshotBuilder(folder)
  return {
    build: async () => {
      const open = db()
      return open === null ? null : builder.build(open)
    },
    write: async (results, sha, siteIcons, filters) => { builder.write(results, sha, siteIcons, filters) },
    reopened: () => {},
    stop: () => {},
  }
}

/** A thread that dies is started again this many times in a session, no more. */
const RESTARTS = 3

export function startSnapshotThread(options: { workerPath: string; indexPath: string; folder: string; db: () => Database | null }): SnapshotBuilds {
  let worker: Worker | null = null
  let stopped = false as boolean
  let restarts = 0
  let nextId = 1
  const waiting = new Map<number, (reply: SnapshotReply | null) => void>()
  const here = snapshotsHere(options.folder, options.db)
  /** Built here, past the restarts: the write goes here too. */
  let builtHere = false

  function start(): Worker | null {
    if (worker !== null || stopped) return worker
    if (restarts > RESTARTS) return null
    const thread = new Worker(options.workerPath, { workerData: { indexPath: options.indexPath, folder: options.folder } })
    worker = thread
    thread.on('message', (reply: SnapshotReply) => {
      const settle = waiting.get(reply.id)
      if (settle === undefined) return
      waiting.delete(reply.id)
      settle(reply)
    })
    thread.on('error', (err) => { console.error('[snapshot] the snapshot thread failed:', err) })
    thread.once('exit', (code) => {
      if (worker === thread) worker = null
      for (const settle of waiting.values()) settle(null)
      waiting.clear()
      if (!stopped) {
        restarts++
        console.error(`[snapshot] the snapshot thread exited with ${code}`)
      }
    })
    return thread
  }

  const ask = (request: SnapshotRequest & { id: number }, thread: Worker): Promise<SnapshotReply | null> =>
    new Promise(resolve => {
      waiting.set(request.id, resolve)
      thread.postMessage(request)
    })

  return {
    async build() {
      const thread = start()
      builtHere = thread === null
      if (thread === null) return stopped ? null : here.build()
      const reply = await ask({ type: 'build', id: nextId++ }, thread)
      if (reply === null) return null
      if (reply.error !== undefined) throw new Error(reply.error)
      return reply.built ?? null
    },
    async write(results, sha, siteIcons, filters = new Map()) {
      if (builtHere) return here.write(results, sha, siteIcons, filters)
      const thread = start()
      if (thread === null) return
      const reply = await ask(
        { type: 'write', id: nextId++, results: [...results].map(([id, ids]) => [id, [...ids]]), sha, siteIcons: { ...siteIcons }, filters: [...filters] },
        thread,
      )
      if (reply?.error !== undefined) throw new Error(reply.error)
    },
    reopened() {
      worker?.postMessage({ type: 'reopen' } satisfies SnapshotRequest)
    },
    stop() {
      stopped = true
      void worker?.terminate()
      worker = null
    },
  }
}
