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
//
// What a load can't rebuild, the trash list, graph positions and image
// widths, has a copy in the workspace folder's `.aleph/` (V2,
// docs/plans/v2-self-contained-workspace.md). Every open reconciles the two
// by the rules in `workspace-files.ts`: a kept index in place, a rebuild by
// seeding the result before its load, so the load's passes see the trash.

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DB_FILENAME, IndexVersionMismatch, indexFiles, openDatabase, removeIndex } from './db/index.js'
import { compactUnwritten, needsRebuild, settleFieldSources, settleSearchQueries, settleTrails } from './org-sync/compact.js'
import { serializeWorkspace, syncWorkspace } from './org-sync/sync.js'
import { hashText, readOrgFileState, recordOrgFile, unwrittenBlocks } from './org-file-state.js'
import type { HistoryWriter } from './history/workspace-history.js'
import {
  readCopies,
  readRecords,
  reconcileKept,
  seedCopies,
  settleCopies,
  type LocalCopies,
} from './workspace-files.js'

/**
 * How the open went. `kept`: the index as it was. `recovered`: the open
 * wrote the index to the file, because it held an edit the file lacked
 * (Aleph stopped before its last write). `rebuilt`: the index was built
 * again from the file.
 */
export type LaunchPath = 'kept' | 'recovered' | 'rebuilt'

export type OpenedWorkspace =
  | { ok: true; db: Database; path: LaunchPath; ms: number }
  | { ok: false; error: unknown }

export interface OpenOptions {
  load: (db: Database, content: string) => void
  /** This build (`buildStamp`): an index another build loaded is rebuilt. */
  build: string
  /** Rebuild whatever the record says: the Rebuild Index command, and a reload (LR1). */
  rebuild?: boolean
  /**
   * The text to load in place of the file's: a reload's merge of the file
   * with what Aleph held unsaved (LR1, docs/plans/live-reload.md). The file
   * is written only once it has loaded.
   */
  content?: string
  /**
   * The workspace's history (H1, docs/plans/history.md): the file as found is
   * committed before the open writes it, and after an edit made outside
   * Aleph, Aleph's version first when the index held one the file lacks.
   */
  history?: {
    record(text: string, writer: HistoryWriter): void
    /** Its last version came from the folder's bundle (V2): it was written elsewhere. */
    readonly fromBundle?: boolean
  }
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
    content = opts.content ?? readFileSync(orgPath, 'utf8')
  } catch (error) {
    return { ok: false, error }
  }
  // The folder's copies, read once for the open's rules (V2).
  const folder = dirname(orgPath)
  const copies = readCopies(folder, now())

  // The file as found goes into the history once, before anything writes it.
  const found = content
  let recorded = false
  const recordFound = (writer: HistoryWriter) => {
    if (recorded) return
    recorded = true
    opts.history?.record(found, writer)
  }

  let kept: Database | null = null
  // An index at a version this build doesn't read is rebuilt, with what a
  // load can't rebuild read straight off its tables.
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
      const matches = state !== null && state.sha256 === hashText(content)
      let path: LaunchPath = 'kept'
      if (state !== null && !matches) {
        // The file changed outside Aleph since Aleph last wrote it, while
        // Aleph was closed: it loads, and the history keeps it as an edit
        // made outside (LR1, Miguel's answer of 2026-10-19). An index holding an
        // edit the file lacks (Aleph stopped within a second of it) has its
        // version kept in the history first: the merge a running Aleph makes
        // needs the text Aleph last wrote, which the index keeps only as a
        // hash.
        if (state.dirty) opts.history?.record(serializeWorkspace(kept), 'aleph')
        recordFound('outside')
      }
      recordFound('aleph')
      if (state !== null && matches) {
        // The index holds an edit the file lacks, and nothing else has
        // written the file since Aleph did: writing the index loses nothing.
        if (state.dirty) {
          content = writeAndRecord(kept, orgPath, opts.build, now())
          path = 'recovered'
        }
        if (state.build === opts.build) {
          const unwritten = unwrittenBlocks(kept)
          if (!needsRebuild(kept, unwritten)) {
            settleFieldSources(kept)
            settleTrails(kept)
            settleSearchQueries(kept)
            if (compactUnwritten(kept, unwritten, now()).length > 0) {
              content = writeAndRecord(kept, orgPath, opts.build, now())
            } else if (unwritten.length > 0) {
              kept.prepare('DELETE FROM org_unwritten').run()
            }
            // The folder's copies, reconciled in place. A trash list that
            // changed for a block the index holds takes the load's passes:
            // the index is rebuilt.
            if (reconcileKept(kept, copies)) {
              settleCopies(kept, folder, copies, now())
              return done(kept, path)
            }
          }
        }
      }
    } catch (err) {
      console.error('[startup] the index failed to catch up with the file; building it again:', err)
    }
  }

  // A history read in from the folder's bundle holds no word of what Aleph
  // last wrote here: a file that differs from its last version changed
  // outside Aleph (V2, docs/plans/v2-self-contained-workspace.md).
  recordFound(opts.history?.fromBundle === true ? 'outside' : 'aleph')
  const local = (kept === null ? stale : readLocalState(kept)) ?? NO_LOCAL_STATE
  try {
    kept?.close()
  } catch {
    // Closing is only to let the rebuilt index take its name.
  }

  let db: Database
  try {
    db = rebuildInto(dir, content, opts.load, { ...local, ...seedCopies(local, copies) })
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
  settleCopies(db, folder, copies, now())
  return done(db, 'rebuilt')
}

function writeAndRecord(db: Database, orgPath: string, build: string, now: number): string {
  const { text, written } = syncWorkspace(db, orgPath)
  recordOrgFile(db, text, written, build, now)
  return text
}

/** What a load can't rebuild: the trash list, the graph's node positions,
 *  and image rows' resized widths (A2), with the record of their copies in
 *  the folder (V2); and the placements' ids, which a load mints afresh. */
interface LocalState extends LocalCopies {
  /**
   * The windows key each row by its placement's id, and so do a row's
   * collapse state and the undo steps: a rebuild that kept them would
   * otherwise remount every row, losing the caret, and open or close rows
   * at random (LR1, a reload in place). A placement is known by its block
   * and its parent, one per pair.
   */
  placements: Array<{ id: string; block_id: string; parent_id: string | null }>
}

/** No old index, or one that can't be read: the folder's copies alone. */
const NO_LOCAL_STATE: LocalState = { trash: [], positions: [], assetWidths: [], records: new Map(), placements: [] }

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
      records: readRecords(db),
      placements: db.prepare('SELECT id, block_id, parent_id FROM placements').all() as LocalState['placements'],
    }
  } catch (err) {
    console.error('[startup] the old index could not be read; its trash list, graph positions and widths come from the folder alone:', err)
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
    console.error('[startup] the old index could not be read; its trash list, graph positions and widths come from the folder alone:', err)
    return null
  } finally {
    db?.close()
  }
}

/** Give each placement the id it had in the index the rebuild replaces. */
function keepPlacementIds(db: Database, placements: LocalState['placements']): void {
  try {
    const keep = db.prepare('UPDATE placements SET id = ? WHERE block_id = ? AND parent_id IS ? AND id != ?')
    db.transaction(() => {
      for (const p of placements) keep.run(p.id, p.block_id, p.parent_id, p.id)
    })()
  } catch (err) {
    // The rows remount; nothing in the index depends on the ids.
    console.error('[startup] the placements’ ids could not be kept through the rebuild:', err)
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
  local: LocalState,
): Database {
  const fresh = `${DB_FILENAME}.new`
  removeIndex(dir, fresh)
  const db = openDatabase(dir, fresh)
  try {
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
    load(db, content)
    keepPlacementIds(db, local.placements)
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
