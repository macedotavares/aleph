// What a load can't rebuild, carried through a rebuild of the index (A2, V2, EA4, EA13, EA14d): the
// graph's places, image widths, covers' places, the settings and the record of the folder's files; and, through the
// swap behind the window, the session's own calendar days. Moved out of `open-workspace.ts`
// (docs/plans/open-workspace-split.md).

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { LIBRARY_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'
import { DB_FILENAME, indexFiles, openDatabase, removeIndex } from './db/index.js'
import { keepCalendarBlocks, readCalendarBlocks } from './services/calendar-blocks.js'
import { settleCalendarTags } from './services/calendar-tags.js'
import { keepLayout, layoutById } from './services/graph-kept.js'
import { readRecords, recordFile, type LocalCopies } from './workspace-files.js'
import { placeholders, quoteIdent } from './db/sql.js'
import type { Dropped } from './document/triggers.js'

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
   * A run of the whole graph's places, by node id (EA14d, part 5): the index
   * keeps them by slot, which a rebuild gives out afresh. None from an index
   * made before them.
   */
  layout?: Array<[id: string, x: number, y: number]>
  /** The files it held back (EA13b, `org_files_ahead`); none from an index made before them. */
  ahead?: string[]
  /** The org files it recorded (`org_files`): a rebuild reads Aleph's copy of one the folder lacks (#2019). None from an index without the record. */
  orgFiles: readonly string[]
  /** The blocks its last save found the files leave out (`org_unwritten`), which its next open would drop (#2016). */
  unwritten?: readonly string[]
}

/** No old index, or one that can't be read: the folder's copies alone. */
export const NO_LOCAL_STATE: LocalState = { positions: [], assetWidths: [], coverPositions: [], settings: [], records: new Map(), placements: [], orgFiles: [] }

export function readLocalState(db: Database): LocalState | null {
  try {
    return {
      positions: db.prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions').all() as LocalState['positions'],
      assetWidths: db.prepare('SELECT block_id, path, width, updated_at FROM asset_widths').all() as LocalState['assetWidths'],
      coverPositions: readCoverPositionsIfAny(db),
      settings: readSettingsIfAny(db),
      records: readRecords(db),
      placements: db.prepare('SELECT id, block_id, parent_id FROM placements').all() as LocalState['placements'],
      layout: readLayoutIfAny(db),
      ahead: readAheadIfAny(db),
      orgFiles: readOrgFilesIfAny(db),
      unwritten: readUnwrittenIfAny(db),
    }
  } catch (err) {
    console.error('[startup] the old index could not be read; its graph positions and widths come from the folder alone:', err)
    return null
  }
}

/** The layout's places an index keeps, when it is one that keeps them (EA14d, part 5). */
function readLayoutIfAny(db: Database): Array<[id: string, x: number, y: number]> {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'graph_layout'").pluck().get() !== undefined
  return has ? layoutById(db) : []
}

/** The covers' places an index keeps, when it is one that keeps them (docs/plans/page-icons-and-covers.md, 3b). */
function readCoverPositionsIfAny(db: Database): LocalState['coverPositions'] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cover_positions'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT block_id, path, y, updated_at FROM cover_positions').all() as LocalState['coverPositions']) : []
}

/** The settings an index keeps, when it is one that keeps them (EA13c). */
function readSettingsIfAny(db: Database): LocalState['settings'] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'workspace_settings'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT key, value, updated_at FROM workspace_settings').all() as LocalState['settings']) : []
}

/** The files an index held back, when it is one that keeps them (EA13b). */
export function readAheadIfAny(db: Database): string[] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'org_files_ahead'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT path FROM org_files_ahead').pluck().all() as string[]) : []
}

/** The org files an index recorded, when it is one that records them (#2019). */
function readOrgFilesIfAny(db: Database): string[] {
  const has = db.prepare("SELECT 1 FROM pragma_table_info('org_files') WHERE name = 'path'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT path FROM org_files').pluck().all() as string[]) : []
}

/** The blocks an index's last save found the files leave out, when it is one that records them (P1). */
function readUnwrittenIfAny(db: Database): string[] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'org_unwritten'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT block_id FROM org_unwritten').pluck().all() as string[]) : []
}

/**
 * What the index `db`, built again, holds none of among the blocks the index
 * before it left out of the files (`was.unwritten`), with the lists they
 * stood in there (`was.placements`): what its next open would have dropped,
 * which the shared record then drops too (#2016). Before, the record kept
 * them, in no file, no trash and no index.
 */
export function droppedBy(db: Database, was: Pick<LocalState, 'unwritten' | 'placements'>): Dropped {
  const unwritten = was.unwritten ?? []
  if (unwritten.length === 0) return { blocks: [], lists: [] }
  const held = new Set(db.prepare('SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?))').pluck().all(JSON.stringify(unwritten)) as string[])
  const blocks = unwritten.filter((id) => !held.has(id))
  const gone = new Set(blocks)
  const lists = [...new Set(was.placements.flatMap((p) => (gone.has(p.block_id) && p.parent_id !== null ? [p.parent_id] : [])))]
  return { blocks, lists }
}

/** The blocks the index's last save found the files leave out, and their placements: what `droppedBy` reads of an index about to be let go. */
export function unwrittenPlaced(db: Database): Pick<LocalState, 'unwritten' | 'placements'> {
  return {
    unwritten: readUnwrittenIfAny(db),
    placements: db
      .prepare('SELECT id, block_id, parent_id FROM placements WHERE block_id IN (SELECT block_id FROM org_unwritten)')
      .all() as LocalState['placements'],
  }
}

/** The local state of an index at another version, opened read-only as it is. */
export function readStaleLocalState(path: string): LocalState | null {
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
 * the background rebuild runs in the jobs process (EA11; EA15b part 8,
 * `./workspace-jobs.ts`).
 */
export function buildIndex(dir: string, name: string, content: string, load: (db: Database, content: string) => void, local: LocalState): void {
  removeIndex(dir, name)
  const db = openDatabase(dir, name)
  try {
    // Positions and widths name blocks the load has not made yet.
    db.pragma('foreign_keys = OFF')
    db.transaction(() => {
      const position = db.prepare('INSERT OR IGNORE INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of local.positions) position.run(r.node_id, r.x, r.y, r.updated_at)
      const width = db.prepare('INSERT OR IGNORE INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of local.assetWidths) width.run(r.block_id, r.path, r.width, r.updated_at)
      const cover = db.prepare('INSERT OR IGNORE INTO cover_positions (block_id, path, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of local.coverPositions) cover.run(r.block_id, r.path, r.y, r.updated_at)
      const setting = db.prepare('INSERT OR IGNORE INTO workspace_settings (key, value, updated_at) VALUES (?, ?, ?)')
      for (const r of local.settings) setting.run(r.key, r.value, r.updated_at)
    })()
    db.pragma('foreign_keys = ON')
    load(db, content)
    keepLayout(db, local.layout ?? [])
    keepPlacementIds(db, local.placements)
    db.close()
  } catch (err) {
    try {
      db.close()
    } catch {
      // why: the failed build is closed only to be removed; the next line removes it and the error is rethrown below.
    }
    removeIndex(dir, name)
    throw err
  }
}

/**
 * What a load can't rebuild, carried from the index `from` into `db`, one
 * built from the files: graph positions and the layout's, image widths, covers' places, the
 * records of the folder's files (the `.aleph` copies and the org files) and
 * the calendar's own days, as `from` holds them now. The rebuild behind the
 * window's swap (EA11, §2); the places' ids came with the build, and its
 * catch-up took the rest. A day the session made and the files leave out
 * (today's page, visited and empty) stays while the windows show it; the
 * next open drops it, as a load of the files would (backlog #1350).
 */
export function carryLocalState(db: Database, from: Database): void {
  const positions = from.prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions').all() as LocalState['positions']
  const widths = from.prepare('SELECT block_id, path, width, updated_at FROM asset_widths').all() as LocalState['assetWidths']
  const covers = readCoverPositionsIfAny(from)
  const settings = readSettingsIfAny(from)
  const records = readRecords(from)
  // What the folder's org files hold, which a render is compared with: a fresh index has none, and its first save wrote every file (#100).
  const orgFiles = from.prepare('SELECT path, blob, size, mtime_ms FROM org_files').raw().all() as unknown[][]
  const calendar = readCalendarBlocks(from)
  // The Library's view, which no file holds (EA12c).
  const libraryView = from.prepare('SELECT * FROM block_views WHERE block_id = ?').get(LIBRARY_BLOCK_ID) as Record<string, unknown> | undefined
  db.pragma('foreign_keys = OFF')
  try {
    db.transaction(() => {
      db.prepare('DELETE FROM graph_node_positions').run()
      const position = db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of positions) position.run(r.node_id, r.x, r.y, r.updated_at)
      db.prepare('DELETE FROM asset_widths').run()
      const width = db.prepare('INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of widths) width.run(r.block_id, r.path, r.width, r.updated_at)
      db.prepare('DELETE FROM cover_positions').run()
      const cover = db.prepare('INSERT INTO cover_positions (block_id, path, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of covers) cover.run(r.block_id, r.path, r.y, r.updated_at)
      db.prepare('DELETE FROM workspace_settings').run()
      const setting = db.prepare('INSERT INTO workspace_settings (key, value, updated_at) VALUES (?, ?, ?)')
      for (const r of settings) setting.run(r.key, r.value, r.updated_at)
      for (const [name, r] of records) recordFile(db, name, r.sha256, r.writtenAt)
      db.prepare('DELETE FROM org_files').run()
      const orgFile = db.prepare('INSERT INTO org_files (path, blob, size, mtime_ms) VALUES (?, ?, ?, ?)')
      for (const r of orgFiles) orgFile.run(...r)
      db.prepare('DELETE FROM block_views WHERE block_id = ?').run(LIBRARY_BLOCK_ID)
      if (libraryView !== undefined) {
        const columns = Object.keys(libraryView)
        db.prepare(`INSERT INTO block_views (${columns.map(quoteIdent).join(', ')}) VALUES (${placeholders(columns.length)})`).run(
          ...columns.map((c) => libraryView[c]),
        )
      }
    })()
  } finally {
    db.pragma('foreign_keys = ON')
  }
  keepCalendarBlocks(db, calendar)
  // The settings carried and the session's days kept: each level's tag on its nodes, as the setting says now (`services/calendar-tags.ts`).
  settleCalendarTags(db)
  keepLayout(db, readLayoutIfAny(from), true)
}

/** Give the index `name` in `dir` the index's own name, the old one gone; it must be closed. */
export function replaceIndex(dir: string, name: string): void {
  removeIndex(dir)
  const from = indexFiles(name)
  const to = indexFiles(DB_FILENAME)
  for (let i = 0; i < from.length; i++) {
    const src = join(dir, present(from[i]))
    if (existsSync(src)) renameSync(src, join(dir, present(to[i])))
  }
}
