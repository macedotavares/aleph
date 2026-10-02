// The open workspace: its index, its org file, and the writer between them.
//
// One at a time. A switch writes what is pending, closes the current one and
// opens the other through the path a launch takes, so returning to a recent
// workspace opens the index it kept (docs/plans/p1-index-outlives-launch.md).

import type { Database } from 'better-sqlite3'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WorkspaceStatus } from '@aleph/shared'
import { DB_FILENAME, openReadonlyConnection } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { renderWorkspace, syncWorkspace } from './org-sync/sync.js'
import { syncTagTemplate } from './services/blocks.js'
import type { Ctx } from './services/context.js'
import type { SemanticIndex } from './services/semantic-search.js'
import { notifyGraphChanged } from './ipc/graph-changed.js'
import { acquireWorkspaceLock } from './workspace-lock.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { hashText, markIndexDirty, readOrgFileState, recordOrgFile } from './org-file-state.js'
import { adoptLegacyIndex, workspaceIndexDir } from './workspace-index.js'

/** How long the flusher waits for quiet before writing the org file. */
const ORG_FLUSH_DEBOUNCE_MS = 1000

export interface OpenRequest {
  /** Move the index every workspace shared before P1 into this one's folder. */
  adoptLegacy?: boolean
  /** Build the index again from the file, whatever its record says. */
  rebuild?: boolean
}

/**
 * Starts a workspace's semantic index from its folder's files, or returns
 * null (no model, tests). Given by the app, which knows where the worker and
 * the model are.
 */
export type StartSemanticIndex = (files: { indexPath: string; vectorsPath: string }) => SemanticIndex | null

export interface WorkspaceSession {
  /** Null while no workspace is open: the setup screen runs without one. */
  getCtx(): Ctx | null
  getStatus(): WorkspaceStatus
  getOrgPath(): string
  /** Open the workspace `status` names, when it is ready, closing any other. */
  open(status: WorkspaceStatus, request?: OpenRequest): void
  /** Write the file now if the index has changed since the last write. */
  flush(): void
  /** Flush, then close the index and let the file go. */
  close(): void
}

interface OpenWorkspace {
  ctx: Ctx
  orgPath: string
  readDb: Database
  release: () => void
  /** Cancel the debounced write. */
  cancel: () => void
  /** Whether the index has changed since the last write. */
  dirty: () => boolean
  write: (db: Database) => void
  semantic: SemanticIndex | null
}

export function createWorkspaceSession(
  appDataDir: string,
  build: string,
  startSemantic?: StartSemanticIndex,
): WorkspaceSession {
  let status: WorkspaceStatus = { path: null, dir: null, status: 'not_configured' }
  let current: OpenWorkspace | null = null

  const load = (db: Database, content: string) =>
    loadWorkspace(db, content, {
      // The template broadcast runs inside the load, so signalling the
      // flusher from it would be redundant: the open writes the file
      // straight after.
      syncTagTemplate: (dd, tag, now) => syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, now),
    })

  function open(next: WorkspaceStatus, request: OpenRequest = {}): void {
    close()
    status = next
    if (next.status !== 'ready' || next.path === null) return
    const orgPath = next.path

    // One writer per org file: another copy of Aleph with its own data
    // directory may have this workspace open already (./workspace-lock.ts).
    const lock = acquireWorkspaceLock(orgPath)
    if (!lock.held) {
      status = { path: orgPath, dir: next.dir, status: 'in_use' }
      return
    }

    // `dir` here is the workspace's INDEX folder in app data; the
    // workspace folder itself is `next.dir` (docs/plans/workspace-vault.md).
    const dir = workspaceIndexDir(appDataDir, next.dir ?? orgPath, orgPath)
    if (request.adoptLegacy === true) adoptLegacyIndex(appDataDir, dir)
    const opened = openWorkspaceIndex(dir, orgPath, { load, build, rebuild: request.rebuild === true })
    if (!opened.ok) {
      // Nothing is written: the file stays as it is (./open-workspace.ts).
      const detail = opened.error instanceof Error ? (opened.error.stack ?? opened.error.message) : String(opened.error)
      console.error('[org] the workspace could not be loaded:', detail)
      try {
        writeFileSync(join(appDataDir, 'startup-error.log'), `${detail}\n`)
      } catch {
        // Nothing further to try.
      }
      status = { path: orgPath, dir: next.dir, status: 'unreadable' }
      lock.release()
      return
    }
    // Written down as well as printed: a packaged app's output goes nowhere,
    // and this is how a launch on the user's machine says which path it took.
    console.log(`[startup] ${orgPath}: index ${opened.path} in ${opened.ms} ms`)
    try {
      writeFileSync(
        join(dir, 'last-open.json'),
        `${JSON.stringify({ path: opened.path, ms: opened.ms, at: new Date().toISOString() }, null, 2)}\n`,
      )
    } catch {
      // A diagnostic only.
    }

    const db = opened.db
    const readDb = openReadonlyConnection(dir)
    // Vectors beside the index, in a file no rebuild touches
    // (docs/plans/s2-semantic-index.md).
    const semantic = startSemantic?.({ indexPath: join(dir, DB_FILENAME), vectorsPath: join(dir, 'vectors.db') }) ?? null
    let dirty = false
    let timer: NodeJS.Timeout | null = null

    // Every write records what it put in the file, in the same tick as the
    // serialize, so no write from the window lands between the two.
    const write = (from: Database) => {
      const { text, written } = syncWorkspace(from, orgPath)
      recordOrgFile(db, text, written, build)
      dirty = false
      // A save is the semantic index's cue: it embeds what changed.
      semantic?.changed()
    }

    // The first change after a write marks the index, so an open after a
    // crash knows it holds an edit the file lacks. Inside a transaction the
    // mark waits for it to end: a rollback would take the mark with it while
    // `dirty` kept it, and the next change would not mark again.
    const markDirty = () => {
      if (dirty) return
      dirty = true
      const persist = () => {
        if (!db.open) return
        try {
          markIndexDirty(db)
        } catch (err) {
          console.error('[org] failed to mark the index changed:', err)
        }
      }
      if (db.inTransaction) setImmediate(persist)
      else persist()
    }

    // Debounced: write commands return as soon as SQLite is updated and only
    // signal here, so file I/O never sits on the keystroke path.
    const requestOrgSync = () => {
      markDirty()
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        try {
          // The read-only connection, so serializing never blocks a write
          // arriving from the window. WAL makes that safe.
          write(readDb)
        } catch (err) {
          console.error('[org] background sync failed:', err)
        }
      }, ORG_FLUSH_DEBOUNCE_MS)
      // A write that stales the org file changed the graph: the window hears
      // it too, so a search node on screen runs again.
      notifyGraphChanged()
    }

    current = {
      ctx: semantic === null ? { db, requestOrgSync } : { db, requestOrgSync, semantic },
      orgPath,
      readDb,
      release: lock.release,
      cancel: () => {
        if (timer !== null) clearTimeout(timer)
        timer = null
      },
      dirty: () => dirty,
      write,
      semantic,
    }
  }

  function flush(): void {
    if (current === null) return
    current.cancel()
    const { db } = current.ctx
    try {
      if (current.dirty()) {
        current.write(db)
        return
      }
      // Nothing marked, and still the index and the file are compared: a
      // write path that forgot to signal would otherwise stay out of the
      // file. Left alone when they agree, so a quit does not touch the file.
      if (readOrgFileState(db)?.sha256 !== hashText(renderWorkspace(db).text)) current.write(db)
    } catch (err) {
      console.error('[org] final sync failed:', err)
    }
  }

  function close(): void {
    if (current === null) return
    flush()
    const { ctx, readDb, release, semantic } = current
    current = null
    semantic?.stop()
    for (const d of [readDb, ctx.db]) {
      try {
        d.close()
      } catch (err) {
        console.error('[org] failed to close the index:', err)
      }
    }
    release()
  }

  return {
    getCtx: () => current?.ctx ?? null,
    getStatus: () => status,
    getOrgPath: () => current?.orgPath ?? '',
    open,
    flush,
    close,
  }
}
