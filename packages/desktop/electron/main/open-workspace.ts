// Opening a workspace: its index, caught up with its org file (P1,
// docs/plans/p1-index-outlives-launch.md).
//
// The index records the text Aleph last wrote to the file
// (`org-file-state.ts`). When the file still holds that text, and this build
// loaded the index, the index already says everything the file says: it
// opens as it is, with no load and no write. Otherwise it is rebuilt from the
// file, into a fresh index that then takes the old one's name.
//
// An index that won't open is rebuilt. A file that won't load is left alone:
// nothing is written after a failed load, because writing an index that does
// not hold the file would replace the user's notes. The old index stays as it
// was, too.

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { DB_FILENAME, IndexVersionMismatch, indexFiles, openDatabase, removeIndex } from './db/index.js'
import { compactUnwritten, needsRebuild, settleFieldSources } from './org-sync/compact.js'
import { serializeWorkspace, syncWorkspace } from './org-sync/sync.js'
import { hashText, readOrgFileState, recordOrgFile, unwrittenBlocks } from './org-file-state.js'
import { keepVersion, recoveryFiles, type AskOutsideEdit } from './outside-edit.js'
import type { HistoryWriter } from './history/workspace-history.js'

/**
 * How the open went. `kept`: the index as it was. `recovered`: the open
 * wrote the index to the file, because it held an edit the file lacked
 * (Aleph stopped before its last write), or because the file changed outside
 * Aleph and the answer was to keep Aleph's version. `rebuilt`: the index was
 * built again from the file.
 */
export type LaunchPath = 'kept' | 'recovered' | 'rebuilt'

export type OpenedWorkspace =
  | { ok: true; db: Database; path: LaunchPath; ms: number }
  | { ok: false; error: unknown }

export interface OpenOptions {
  load: (db: Database, content: string) => void
  /** This build (`buildStamp`): an index another build loaded is rebuilt. */
  build: string
  /** Rebuild whatever the record says: the Rebuild Index command. */
  rebuild?: boolean
  /**
   * The file changed outside Aleph since Aleph last wrote it: load it, or
   * keep the index and write it over the file (P2). Loading, when absent.
   */
  askOutsideEdit?: AskOutsideEdit
  /**
   * The workspace's history (H1, docs/plans/history.md): the file as found is
   * committed before the open writes it, and an outside edit's two versions
   * in the order the answer leaves them.
   */
  history?: { record(text: string, writer: HistoryWriter): void }
  now?: () => number
}

/** Open the index in `dir` for the org file at `orgPath`. */
export function openWorkspaceIndex(dir: string, orgPath: string, opts: OpenOptions): OpenedWorkspace {
  const start = performance.now()
  const now = opts.now ?? Date.now
  const done = (db: Database, path: LaunchPath): OpenedWorkspace => ({
    ok: true,
    db,
    path,
    ms: Math.round(performance.now() - start),
  })

  let content: string
  try {
    content = readFileSync(orgPath, 'utf8')
  } catch (error) {
    return { ok: false, error }
  }

  // The file as found goes into the history once, before anything writes it.
  const found = content
  let recorded = false
  const recordFound = (writer: HistoryWriter) => {
    if (recorded) return
    recorded = true
    opts.history?.record(found, writer)
  }

  let kept: Database | null = null
  // An index at a version this build doesn't read is rebuilt, with what
  // lives only in it read straight off its tables.
  let stale: LocalState | null = null
  if (existsSync(join(dir, DB_FILENAME))) {
    try {
      kept = openDatabase(dir)
    } catch (err) {
      if (err instanceof IndexVersionMismatch) {
        console.info(`[startup] ${err.message}; building it again from the file`)
        stale = readStaleLocalState(join(dir, DB_FILENAME))
      } else {
        console.error('[startup] the index failed to open; building it again:', err)
      }
      removeIndex(dir)
    }
  }

  if (kept !== null && opts.rebuild !== true) {
    try {
      const state = readOrgFileState(kept)
      let matches = state !== null && state.sha256 === hashText(content)
      let path: LaunchPath = 'kept'
      if (state !== null && !matches) {
        // The file changed outside Aleph since Aleph last wrote it. Nothing
        // is loaded or written over it without asking; the version not kept
        // goes where it can be found.
        const keptAs = recoveryFiles(dir, now())
        const answer = opts.askOutsideEdit?.({ orgPath, unsaved: state.dirty, keptAs }) ?? 'load'
        if (answer === 'keep') {
          keepVersion(keptAs.file, content, 'the version of the file changed outside Aleph')
          recordFound('outside')
          content = writeAndRecord(kept, orgPath, opts.build, now())
          matches = true
          path = 'recovered'
        } else {
          const aleph = serializeWorkspace(kept)
          keepVersion(keptAs.aleph, aleph, 'Aleph’s version, replaced by the file’s')
          opts.history?.record(aleph, 'aleph')
          recordFound('outside')
        }
      }
      recordFound('aleph')
      if (state !== null && matches) {
        // The index holds an edit the file lacks, and nothing else has
        // written the file since Aleph did: writing the index loses nothing.
        if (state.dirty && path === 'kept') {
          content = writeAndRecord(kept, orgPath, opts.build, now())
          path = 'recovered'
        }
        if (state.build === opts.build) {
          const unwritten = unwrittenBlocks(kept)
          if (!needsRebuild(kept, unwritten)) {
            settleFieldSources(kept)
            if (compactUnwritten(kept, unwritten, now()).length > 0) {
              content = writeAndRecord(kept, orgPath, opts.build, now())
            } else if (unwritten.length > 0) {
              kept.prepare('DELETE FROM org_unwritten').run()
            }
            return done(kept, path)
          }
        }
      }
    } catch (err) {
      console.error('[startup] the index failed to catch up with the file; building it again:', err)
    }
  }

  recordFound('aleph')
  const local = kept === null ? stale : readLocalState(kept)
  try {
    kept?.close()
  } catch {
    // Closing is only to let the rebuilt index take its name.
  }

  let db: Database
  try {
    db = rebuildInto(dir, content, opts.load, local)
  } catch (error) {
    return { ok: false, error }
  }
  // What the repair passes changed reaches the file, and the record starts.
  // A write that fails leaves no record, so the next open rebuilds again.
  try {
    writeAndRecord(db, orgPath, opts.build, now())
  } catch (err) {
    console.error('[org] the write after the load failed:', err)
  }
  return done(db, 'rebuilt')
}

function writeAndRecord(db: Database, orgPath: string, build: string, now: number): string {
  const { text, written } = syncWorkspace(db, orgPath)
  recordOrgFile(db, text, written, build, now)
  return text
}

/** What lives only in the index: the trash list, the graph's node
 *  positions, and image rows' resized widths (A2). */
interface LocalState {
  trash: Array<{ block_id: string; trashed_at: number }>
  positions: Array<{ node_id: string; x: number; y: number; updated_at: number }>
  assetWidths: Array<{ block_id: string; path: string; width: number; updated_at: number }>
}

function readLocalState(db: Database): LocalState | null {
  try {
    return {
      trash: db.prepare('SELECT block_id, trashed_at FROM trash').all() as LocalState['trash'],
      positions: db
        .prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions')
        .all() as LocalState['positions'],
      assetWidths: db
        .prepare('SELECT block_id, path, width, updated_at FROM asset_widths')
        .all() as LocalState['assetWidths'],
    }
  } catch (err) {
    console.error('[startup] the old index could not be read; its trash list and graph positions go:', err)
    return null
  }
}

/** The local state of an index at another version, opened read-only as it is. */
function readStaleLocalState(path: string): LocalState | null {
  let db: Database | null = null
  try {
    db = new Sqlite(path, { readonly: true })
    return readLocalState(db)
  } catch (err) {
    console.error('[startup] the old index could not be read; its trash list and graph positions go:', err)
    return null
  } finally {
    db?.close()
  }
}

/**
 * Load `content` into a fresh index beside the old one, then give it the old
 * one's name. Filling an empty index takes half as long as emptying a full
 * one and filling it again. The old index must be closed.
 */
function rebuildInto(
  dir: string,
  content: string,
  load: OpenOptions['load'],
  local: LocalState | null,
): Database {
  const fresh = `${DB_FILENAME}.new`
  removeIndex(dir, fresh)
  const db = openDatabase(dir, fresh)
  try {
    if (local !== null) {
      // The trash list names blocks the load has not made yet.
      db.pragma('foreign_keys = OFF')
      db.transaction(() => {
        const trash = db.prepare('INSERT OR IGNORE INTO trash (block_id, trashed_at) VALUES (?, ?)')
        for (const r of local.trash) trash.run(r.block_id, r.trashed_at)
        const position = db.prepare(
          'INSERT OR IGNORE INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)',
        )
        for (const r of local.positions) position.run(r.node_id, r.x, r.y, r.updated_at)
        const width = db.prepare(
          'INSERT OR IGNORE INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)',
        )
        for (const r of local.assetWidths) width.run(r.block_id, r.path, r.width, r.updated_at)
      })()
      db.pragma('foreign_keys = ON')
    }
    load(db, content)
    db.close()
  } catch (err) {
    try {
      db.close()
    } catch {
      // Already closed.
    }
    removeIndex(dir, fresh)
    throw err
  }
  removeIndex(dir)
  const from = indexFiles(fresh)
  const to = indexFiles(DB_FILENAME)
  for (let i = 0; i < from.length; i++) {
    const src = join(dir, from[i]!)
    if (existsSync(src)) renameSync(src, join(dir, to[i]!))
  }
  return openDatabase(dir)
}
