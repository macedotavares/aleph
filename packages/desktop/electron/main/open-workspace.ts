// Opening a workspace: its index, caught up with its org file (P1,
// docs/plans/p1-index-outlives-launch.md).
//
// The index records the text Aleph last wrote to the file
// (`org-file-state.ts`). When the file still holds that text, and a load of
// this build's version built the index (`org-sync/load-version.ts`, EA11),
// the index already says everything the file says: it opens as it is, with
// no load and no write. Otherwise it is rebuilt from the
// file, into a fresh index that then takes the old one's name.
//
// An index that won't open is rebuilt. A file that won't load is left alone:
// nothing is written after a failed load, because writing an index that does
// not hold the file would replace the user's notes. The old index stays as it
// was, too.
//
// What a load of the org file can't rebuild has a copy in the workspace
// folder's `.aleph/`: graph positions and image widths (V2,
// docs/plans/v2-self-contained-workspace.md), reconciled by the rules in
// `workspace-files.ts`, a kept index in place, a rebuild by seeding the
// result before its load; and the trash, as Org in `trash.org`, which a
// rebuild loads with the org file (EA4, `workspace-trash.ts`).

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DB_FILENAME, IndexVersionMismatch, indexFiles, openDatabase, removeIndex } from './db/index.js'
import {
  compactUnwritten,
  namesTrashedSchema,
  needsRebuild,
  settleFieldSources,
  settleSearchQueries,
  settleTrails,
} from './org-sync/compact.js'
import { renderWorkspace, serializeWorkspace, writeOrgText } from './org-sync/sync.js'
import { renderTrash, trashShown } from './org-sync/trash-render.js'
import { settleTrashHeld } from './services/trash-held.js'
import { isCalendarBlock, keepCalendarBlocks, readCalendarBlocks, type KeptCalendarBlock } from './services/calendar-blocks.js'
import { hashText, leftOut, readOrgFileState, recordOrgFile, unwrittenBlocks } from './org-file-state.js'
import type { HistoryWriter } from './history/workspace-history.js'
import {
  forgetFile,
  readCopies,
  readRecords,
  recordFile,
  reconcileKept,
  seedCopies,
  settleCopies,
  type FoundText,
  type LocalCopies,
} from './workspace-files.js'
import {
  TRASH_FILE,
  readTrashFile,
  trashFileStands,
  trashRecord,
  trashToLoad,
  unwrittenBeside,
  writeTrashFile,
} from './workspace-trash.js'

/**
 * How the open went. `kept`: the index as it was. `recovered`: the open
 * wrote the index to the file, because it held an edit the file lacked
 * (Aleph stopped before its last write). `reloaded`: the index took the file
 * changed while Aleph was closed by heading (EA11). `rebuilt`: the index was
 * built again from the file.
 */
export type LaunchPath = 'kept' | 'recovered' | 'reloaded' | 'rebuilt'

export type OpenedWorkspace =
  | {
      ok: true
      db: Database
      path: LaunchPath
      ms: number
      /**
       * The load's version that built the index, when it is another one
       * (`behind`): the index serves, and is rebuilt behind the window
       * (EA11, §2). Its saves record this one until then.
       */
      builtBy?: string
    }
  | { ok: false; error: unknown }

export interface OpenOptions {
  /** Load the org file's text, and the trash file's (EA4). */
  load: (db: Database, content: string, trash: string) => void
  /**
   * Bring an index from the files it holds to others, by heading (EA11,
   * `org-sync/reload.ts`): a file changed while Aleph was closed. Without it,
   * the index is built again.
   */
  reload?: (db: Database, before: { text: string; trash: string }, after: { text: string; trash: string }) => { ok: boolean }
  /** The load's version (`LOAD_STAMP`): an index another version built is rebuilt. */
  loadVersion: string
  /** Rebuild whatever the record says: the Rebuild Index command, and a reload (LR1). */
  rebuild?: boolean
  /**
   * An index another version of the load built opens as it is, for the
   * caller to rebuild behind the window (EA11, §2); without it, it is
   * rebuilt here.
   */
  behind?: boolean
  /**
   * The text to load in place of the file's: a reload's merge of the file
   * with what Aleph held unsaved (LR1, docs/plans/live-reload.md). The file
   * is written only once it has loaded.
   */
  content?: string
  /** The trash file's text to load in place of the folder's: a reload's, with the session's trash (EA4). */
  trash?: string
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
  const done = (db: Database, path: LaunchPath, builtBy?: string): OpenedWorkspace => ({
    ok: true,
    db,
    path,
    ms: Math.round(performance.now() - start),
    ...(builtBy === undefined ? {} : { builtBy }),
  })

  let content: string
  try {
    content = opts.content ?? readFileSync(orgPath, 'utf8')
  } catch (error) {
    return { ok: false, error }
  }
  // The folder's copies, read once for the open's rules (V2), and its trash (EA4).
  const folder = dirname(orgPath)
  const copies = readCopies(folder, now())
  let trashFile = readTrashFile(folder)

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
      let state = readOrgFileState(kept)
      let matches = state !== null && state.sha256 === hashText(content)
      let path: LaunchPath = 'kept'
      // Another version of the load built it: it serves, when the caller
      // rebuilds behind the window, and what the open writes says so.
      const serves = state !== null && (state.loadVersion === opts.loadVersion || opts.behind === true)
      const version = state?.loadVersion ?? opts.loadVersion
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
        // A clean index this load built takes it by heading (EA11): from what
        // it holds, rendered, to the files, and writes back what the passes
        // changed. Otherwise it is built again, below.
        if (opts.reload !== undefined && !state.dirty && serves) {
          const held = renderWorkspace(kept)
          const before = { text: held.text, trash: renderTrash(kept, held.written).text }
          const trash = trashToLoad(trashFile, trashRecord(kept), () => ownTrash(kept!))
          if (opts.reload(kept, before, { text: content, trash }).ok) {
            content = writeWorkspaceFiles(kept, orgPath, version, now(), folder, trashFile)
            trashFile = readTrashFile(folder)
            state = readOrgFileState(kept)
            matches = true
            path = 'reloaded'
          }
        }
      }
      recordFound('aleph')
      if (state !== null && matches) {
        // The index holds an edit the file lacks, and nothing else has
        // written the file since Aleph did: writing the index loses nothing.
        if (state.dirty) {
          content = writeWorkspaceFiles(kept, orgPath, version, now(), folder)
          trashFile = readTrashFile(folder)
          path = 'recovered'
        }
        // The kept index stands with the trash file as this Mac left it: one
        // another writer changed is loaded, joined by this Mac's newer
        // entries. A row naming a definition or a tag in the trash is one no
        // load keeps: the index is rebuilt, once.
        if (serves && trashFileStands(trashRecord(kept), trashFile) && !namesTrashedSchema(kept)) {
          // A year, month or day the file leaves out stays, with its id: a
          // page, an undo step or Recent may name it (`keepCalendarBlocks`).
          const unwritten = unwrittenBlocks(kept).filter(id => !isCalendarBlock(kept, id))
          if (!needsRebuild(kept, unwritten)) {
            settleFieldSources(kept)
            settleTrails(kept)
            settleSearchQueries(kept)
            if (compactUnwritten(kept, unwritten, now()).length > 0) {
              content = writeWorkspaceFiles(kept, orgPath, version, now(), folder)
            } else if (unwritten.length > 0) {
              kept.prepare('DELETE FROM org_unwritten').run()
            }
            // What the trash holds, settled however the session ended (EA4).
            settleTrashHeld(kept)
            // A trash file gone from the folder, or unreadable, is written
            // again from the index; its record says nothing of it now.
            if (trashFile.kind !== 'text') {
              forgetFile(kept, TRASH_FILE)
              if (trashShown(kept).length > 0) writeTrashFile(kept, folder, renderTrash(kept, renderWorkspace(kept).written), now())
            }
            // The folder's copies, reconciled in place.
            reconcileKept(kept, copies)
            settleCopies(kept, folder, copies, now())
            return done(kept, path, version === opts.loadVersion ? undefined : version)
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
  // The trash the rebuild loads, read off the old index before it closes
  // when it is to join another writer's file, or stand for a missing one.
  const trash = opts.trash ?? trashToLoad(trashFile, local.records.get(TRASH_FILE) ?? null, kept === null ? null : () => ownTrash(kept))
  try {
    kept?.close()
  } catch {
    // Closing is only to let the rebuilt index take its name.
  }

  let db: Database
  try {
    db = rebuildInto(dir, content, (d, c) => opts.load(d, c, trash), { ...local, ...seedCopies(local, copies) })
  } catch (error) {
    return { ok: false, error }
  }
  // What the repair passes changed reaches the files, and the record starts.
  // A write that fails leaves no record, so the next open rebuilds again.
  try {
    writeWorkspaceFiles(db, orgPath, opts.loadVersion, now(), folder, trashFile)
  } catch (err) {
    console.error('[org] the write after the load failed:', err)
  }
  settleCopies(db, folder, copies, now())
  return done(db, 'rebuilt')
}

/** The trash of an index about to be rebuilt; an index that can't render it gives none. */
function ownTrash(db: Database): ReturnType<typeof renderTrash> {
  try {
    return renderTrash(db, renderWorkspace(db).written)
  } catch (err) {
    console.error('[startup] the old index’s trash could not be read; the folder’s stands:', err)
    return { text: '', held: new Set(), trashed: new Set(), reads: new Set(), entries: [] }
  }
}

/**
 * Write the index to the org file, and its trash to the trash file first,
 * and record what each holds: the open's write, which a session's save
 * matches (`OrgWriter`, `TrashFile`). `found` is the trash file the open
 * read, which it may write over: the open loaded it.
 */
export function writeWorkspaceFiles(
  db: Database,
  orgPath: string,
  loadVersion: string,
  now: number = Date.now(),
  folder: string = dirname(orgPath),
  found?: FoundText,
): string {
  const { text, written } = renderWorkspace(db)
  const trash = renderTrash(db, written)
  if (!writeTrashFile(db, folder, trash, now, found?.kind === 'text' ? found.sha256 : undefined)) {
    console.error(`[workspace] .aleph/${TRASH_FILE} changed outside Aleph while it opened: left as it is, for the next open to join`)
  }
  writeOrgText(orgPath, text)
  recordOrgFile(db, text, written, loadVersion, now, unwrittenBeside(db, leftOut(db, written), trash))
  return text
}

/** What a load can't rebuild: the graph's node positions and image rows'
 *  resized widths (A2), with the record of the folder's files (V2, EA4);
 *  and the placements' ids, which a load mints afresh. */
export interface LocalState extends LocalCopies {
  /**
   * The windows key each row by its placement's id, and so do a row's
   * collapse state and the undo steps: a rebuild that kept them would
   * otherwise remount every row, losing the caret, and open or close rows
   * at random (LR1, a reload in place). A placement is known by its block
   * and its parent, one per pair.
   */
  placements: Array<{ id: string; block_id: string; parent_id: string | null }>
  /**
   * The years, months and days, with their ids: the file leaves out a day
   * holding no rows, and a load would make it again with another id, leaving
   * a page on it empty (`keepCalendarBlocks`).
   */
  calendar: KeptCalendarBlock[]
}

/** No old index, or one that can't be read: the folder's copies alone. */
export const NO_LOCAL_STATE: LocalState = { positions: [], assetWidths: [], records: new Map(), placements: [], calendar: [] }

export function readLocalState(db: Database): LocalState | null {
  try {
    return {
      positions: db
        .prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions')
        .all() as LocalState['positions'],
      assetWidths: db
        .prepare('SELECT block_id, path, width, updated_at FROM asset_widths')
        .all() as LocalState['assetWidths'],
      records: readRecords(db),
      placements: db.prepare('SELECT id, block_id, parent_id FROM placements').all() as LocalState['placements'],
      calendar: readCalendarBlocks(db),
    }
  } catch (err) {
    console.error('[startup] the old index could not be read; its graph positions and widths come from the folder alone:', err)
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
    console.error('[startup] the old index could not be read; its graph positions and widths come from the folder alone:', err)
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
 * Load `content` into a fresh index named `name` in `dir`, carrying what a
 * load can't rebuild (`local`), and close it: a rebuild's first half, which
 * the background rebuild runs on a worker (EA11, `../rebuild-worker.ts`).
 */
export function buildIndex(
  dir: string,
  name: string,
  content: string,
  load: (db: Database, content: string) => void,
  local: LocalState,
): void {
  removeIndex(dir, name)
  const db = openDatabase(dir, name)
  try {
    // Positions and widths name blocks the load has not made yet.
    db.pragma('foreign_keys = OFF')
    db.transaction(() => {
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
    keepCalendarBlocks(db, local.calendar)
    keepPlacementIds(db, local.placements)
    db.close()
  } catch (err) {
    try {
      db.close()
    } catch {
      // Already closed.
    }
    removeIndex(dir, name)
    throw err
  }
}

/**
 * What a load can't rebuild, carried from the index `from` into `db`, one
 * built from the files: graph positions, image widths, the record of the
 * folder's files and the calendar's own days, as `from` holds them now. The
 * rebuild behind the window's swap (EA11, §2); the places' ids came with the
 * build, and its catch-up took the rest.
 */
export function carryLocalState(db: Database, from: Database): void {
  const positions = from.prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions').all() as LocalState['positions']
  const widths = from.prepare('SELECT block_id, path, width, updated_at FROM asset_widths').all() as LocalState['assetWidths']
  const records = readRecords(from)
  const calendar = readCalendarBlocks(from)
  db.pragma('foreign_keys = OFF')
  try {
    db.transaction(() => {
      db.prepare('DELETE FROM graph_node_positions').run()
      const position = db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of positions) position.run(r.node_id, r.x, r.y, r.updated_at)
      db.prepare('DELETE FROM asset_widths').run()
      const width = db.prepare('INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of widths) width.run(r.block_id, r.path, r.width, r.updated_at)
      for (const [name, r] of records) recordFile(db, name, r.sha256, r.writtenAt)
    })()
  } finally {
    db.pragma('foreign_keys = ON')
  }
  keepCalendarBlocks(db, calendar)
}

/** Give the index `name` in `dir` the index's own name, the old one gone; it must be closed. */
export function replaceIndex(dir: string, name: string): void {
  removeIndex(dir)
  const from = indexFiles(name)
  const to = indexFiles(DB_FILENAME)
  for (let i = 0; i < from.length; i++) {
    const src = join(dir, from[i]!)
    if (existsSync(src)) renameSync(src, join(dir, to[i]!))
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
  load: (db: Database, content: string) => void,
  local: LocalState,
): Database {
  const fresh = `${DB_FILENAME}.new`
  buildIndex(dir, fresh, content, load, local)
  replaceIndex(dir, fresh)
  return openDatabase(dir)
}
