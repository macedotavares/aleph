// What a load can't rebuild, carried through a rebuild of the index (A2, V2, EA4, EA13, EA14d): the
// graph's places, image widths, covers' places, the settings, the shared nodes' rooms and stays, the rows moved out
// of them and the record of the folder's files; and, through the swap behind the window, the session's own calendar
// days. Moved out of `open-workspace.ts` (docs/plans/open-workspace-split.md).

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { LIBRARY_BLOCK_ID, joinFolder, namedByLayout, scanSections } from '@aleph/org'
import { present } from '@aleph/shared'
import { DB_FILENAME, indexFiles, openDatabase, removeIndex } from './db/index.js'
import { keepCalendarBlocks, readCalendarBlocks } from './services/calendar-blocks.js'
import { settleCalendarTags } from './services/calendar-tags.js'
import { keepLayout, layoutById } from './services/graph-kept.js'
import { keepWaits, readWaits, type WaitRow } from './services/labels.js'
import { readRecords, recordFile, type LocalCopies } from './workspace-files.js'
import { placeholders, quoteIdent } from './db/sql.js'
import type { Dropped, Missed } from './document/triggers.js'
import { readOrgFileRecords, type OrgFileRecord } from './org-file-state.js'
import { keepTheirTrash, readTheirTrash, type WaitingEntry } from './services/theirs-trash.js'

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
  /** What it recorded of each: a rebuild reads Aleph's copy of one whose bytes are online only and as recorded (#1420). None from an index without the record. */
  orgRecords?: ReadonlyMap<string, OrgFileRecord>
  /** The blocks it held: a rebuild names for the shared record those the new index lacks (#2031). None from no old index. */
  blocks?: readonly string[]
  /** The blocks its Trash held at their root: a rebuild names for the shared record those the new index holds out of it (#2126). None from no old index. */
  trashed?: readonly string[]
  /** Whether it held an edit the files lack (`org_file_state.dirty`), as a crash within a second of a write leaves it. */
  dirty?: boolean
  /**
   * The shared nodes' rooms (`shared_rooms`, docs/plans/shared-node.md, D9, D11): each computer's own, and one that doesn't
   * write the files may hold one whose manifest the folder lacks still. None from an index made before them.
   */
  rooms?: RoomRow[]
  /**
   * The stays the person holds of each shared node and those that ended (`shared_stays`, `shared_stays_ended`,
   * docs/plans/accepted-stay.md): the workspace's document keeps them, and a rebuild keeps them beside the rooms. None
   * from an index made before them.
   */
  stays?: StayRows
  /**
   * The rows moved out of a shared node (`shared_taken_out`, docs/plans/moved-out-row.md): the workspace's document
   * keeps them, and a rebuild keeps them as it keeps the stays. None from an index made before them.
   */
  takenOut?: TakenOutRow[]
  /** The labels that wait for a rename to end (`labels_waiting`, #2427), which no file holds. None from an index made before them. */
  waits?: WaitRow[]
  /** The Trash's entries from a node someone else shared that the person never placed (`shared_trash_waiting`, #2287), which no file holds. None from an index made before them. */
  theirTrash?: WaitingEntry[]
}

/** The rows of `shared_stays` and `shared_stays_ended`, each as the table holds it. */
interface StayRows {
  held: Array<{ node_id: string; room: string; stay: number; relay: string; opened_at: string; owner: string | null; theirs: number }>
  ended: Array<{ node_id: string; room: string; stay: number; by_choice: number }>
}

/** A row of `shared_taken_out`, as the table holds it. */
interface TakenOutRow {
  node_id: string
  block_id: string
  id: string
  taken_at: number
  point: string | null
}

/** A shared node's room, as `shared_rooms` holds it, with whose the node is. */
interface RoomRow {
  node_id: string
  room: string
  relay: string
  opened_at: string
  owner: string | null
  theirs: number
  stay: number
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
      orgRecords: readOrgRecordsIfAny(db),
      blocks: db.prepare('SELECT id FROM blocks').pluck().all() as string[],
      trashed: readTrashRootsIfAny(db),
      dirty: readDirtyIfAny(db),
      rooms: readRoomsIfAny(db),
      stays: readStaysIfAny(db),
      takenOut: readTakenOutIfAny(db),
      waits: readWaits(db),
      theirTrash: readTheirTrash(db),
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

/**
 * The shared nodes' rooms an index keeps, when it is one that keeps them (migration v76), with whose each node is
 * where the index has the columns (v78) and the stay this computer holds where it has that one (v80). An index made
 * before them gives null, 0 and 0.
 */
function readRoomsIfAny(db: Database): RoomRow[] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'shared_rooms'").pluck().get() !== undefined
  if (!has) return []
  const column = db.prepare("SELECT 1 FROM pragma_table_info('shared_rooms') WHERE name = ?")
  const whose = column.get('theirs') !== undefined ? 'owner, theirs' : 'NULL AS owner, 0 AS theirs'
  const stay = column.get('stay') !== undefined ? 'stay' : '0 AS stay'
  return db.prepare(`SELECT node_id, room, relay, opened_at, ${whose}, ${stay} FROM shared_rooms`).all() as RoomRow[]
}

/** `rooms` written into `db`, in place of what it holds. */
function keepRooms(db: Database, rooms: readonly RoomRow[]): void {
  db.prepare('DELETE FROM shared_rooms').run()
  const room = db.prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs, stay) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const r of rooms) room.run(r.node_id, r.room, r.relay, r.opened_at, r.owner, r.theirs, r.stay)
}

/** The stays an index keeps, when it is one that keeps them (migration v81). */
function readStaysIfAny(db: Database): StayRows {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'shared_stays'").pluck().get() !== undefined
  if (!has) return { held: [], ended: [] }
  return {
    held: db.prepare('SELECT node_id, room, stay, relay, opened_at, owner, theirs FROM shared_stays').all() as StayRows['held'],
    ended: db.prepare('SELECT node_id, room, stay, by_choice FROM shared_stays_ended').all() as StayRows['ended'],
  }
}

/** `stays` written into `db`, in place of what it holds. */
function keepStays(db: Database, stays: StayRows): void {
  db.prepare('DELETE FROM shared_stays').run()
  db.prepare('DELETE FROM shared_stays_ended').run()
  const held = db.prepare('INSERT INTO shared_stays (node_id, room, stay, relay, opened_at, owner, theirs) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const r of stays.held) held.run(r.node_id, r.room, r.stay, r.relay, r.opened_at, r.owner, r.theirs)
  const ended = db.prepare('INSERT INTO shared_stays_ended (node_id, room, stay, by_choice) VALUES (?, ?, ?, ?)')
  for (const r of stays.ended) ended.run(r.node_id, r.room, r.stay, r.by_choice)
}

/** The rows moved out of a shared node, when the index is one that keeps them (migration v82, in v85's shape). */
function readTakenOutIfAny(db: Database): TakenOutRow[] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'shared_taken_out'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT node_id, block_id, id, taken_at, point FROM shared_taken_out').all() as TakenOutRow[]) : []
}

/** `rows` written into `db`, in place of what it holds. */
function keepTakenOut(db: Database, rows: readonly TakenOutRow[]): void {
  db.prepare('DELETE FROM shared_taken_out').run()
  const taken = db.prepare('INSERT INTO shared_taken_out (node_id, block_id, id, taken_at, point) VALUES (?, ?, ?, ?, ?)')
  for (const r of rows) taken.run(r.node_id, r.block_id, r.id, r.taken_at, r.point)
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

/** What an index recorded of each org file, when it is one that records its blob, size and time (#1420). */
function readOrgRecordsIfAny(db: Database): ReadonlyMap<string, OrgFileRecord> {
  const has = db.prepare("SELECT count(*) FROM pragma_table_info('org_files') WHERE name IN ('path', 'blob', 'size', 'mtime_ms')").pluck().get() === 4
  return has ? readOrgFileRecords(db) : new Map()
}

/** The blocks an index's Trash held at their root, when it is one that records the root (#2126). */
function readTrashRootsIfAny(db: Database): string[] {
  const has = db.prepare("SELECT 1 FROM pragma_table_info('trash') WHERE name = 'root_id'").pluck().get() !== undefined
  return has ? trashRoots(db) : []
}

/** Whether an index held an edit the files lack, when it is one that records it (`org_file_state`). */
function readDirtyIfAny(db: Database): boolean {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'org_file_state'").pluck().get() !== undefined
  return has && db.prepare('SELECT dirty FROM org_file_state WHERE id = 1').pluck().get() === 1
}

/**
 * What the index `db`, built again, holds none of among the blocks the
 * index before it held (`was.blocks`), with the lists they stood in there:
 * what the rebuild dropped, which the shared record then drops too, as a
 * write's triggers would have named it (#2016, #2031). `written`, when
 * given, keeps it to the blocks Aleph's last write of the files held: the
 * rebuild can't vouch for the rest (`lastWriteIds`). Those the last write
 * lacked are no drop: the files missed them (`missed`, #2050), and the
 * session brings them back from the record (`followRebuild`).
 *
 * The document reads the rebuilt index again by what it holds: the lists it
 * holds rows in and the trash rows it holds (#2126). So the lists named also
 * hold every list the index before held rows in and `db` holds none in
 * (`emptied`), because a row moved out of a list it was alone in stayed there
 * in the record. And `untrashed` names each block the index before held in
 * the Trash, at its root, that `db` holds out of it, because the record kept
 * a delete the files no longer hold. Both are named whatever `written` holds:
 * they are read once what the files missed is back.
 */
export function droppedBy(db: Database, was: Pick<LocalState, 'blocks' | 'placements' | 'trashed'>, written: ReadonlySet<string> | null = null): Dropped {
  const before = was.blocks ?? []
  if (before.length === 0) return { blocks: [], lists: [] }
  const held = new Set(db.prepare('SELECT id FROM blocks').pluck().all() as string[])
  const lost = before.filter((id) => !held.has(id))
  const blocks = written === null ? lost : lost.filter((id) => written.has(id))
  const dropped: Dropped = { blocks, lists: [...new Set([...listsHolding(was.placements, blocks), ...emptied(db, was.placements)])] }
  const roots = new Set(trashRoots(db))
  const untrashed = (was.trashed ?? []).filter((id) => held.has(id) && !roots.has(id))
  if (untrashed.length > 0) dropped.untrashed = untrashed
  const missed = written === null ? [] : lost.filter((id) => !written.has(id))
  return missed.length === 0 ? dropped : { ...dropped, missed: missedOf(was.placements, missed) }
}

/** The parents `placements` place any of `ids` under. */
function listsHolding(placements: LocalState['placements'], ids: readonly string[]): string[] {
  const of = new Set(ids)
  return [...new Set(placements.flatMap((p) => (of.has(p.block_id) && p.parent_id !== null ? [p.parent_id] : [])))]
}

/** The blocks `db`'s Trash holds at their root, as the record keeps its trash rows. */
function trashRoots(db: Database): string[] {
  return db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL').pluck().all() as string[]
}

/** The parents `placements` place a row under that `db` places none under (#2126). */
function emptied(db: Database, placements: LocalState['placements']): string[] {
  const holding = new Set(db.prepare('SELECT DISTINCT parent_id FROM placements WHERE parent_id IS NOT NULL').pluck().all() as string[])
  return [...new Set(placements.flatMap((p) => (p.parent_id === null || holding.has(p.parent_id) ? [] : [p.parent_id])))]
}

/** What the files missed, by whether the index before the rebuild placed each, with the lists the placed ones stood in. */
function missedOf(placements: LocalState['placements'], ids: readonly string[]): Missed {
  const placedIds = new Set(placements.flatMap((p) => (p.parent_id === null ? [] : [p.block_id])))
  const placed = ids.filter((id) => placedIds.has(id))
  return { placed, lists: listsHolding(placements, placed), unplaced: ids.filter((id) => !placedIds.has(id)) }
}

/** The blocks an open index holds, their placements and its Trash's roots: what `droppedBy` reads of the index a swap lets go (#2031, #2126). */
export function heldBy(db: Database): Pick<LocalState, 'blocks' | 'placements' | 'trashed'> {
  return {
    blocks: db.prepare('SELECT id FROM blocks').pluck().all() as string[],
    placements: db.prepare('SELECT id, block_id, parent_id FROM placements').all() as LocalState['placements'],
    trashed: trashRoots(db),
  }
}

/** The ids of the headings a folder's joined text writes with a drawer: what Aleph's last write of the files held. */
export function idsIn(text: string): Set<string> {
  return new Set(scanSections(text).byId.keys())
}

/**
 * Aleph's last write of the files, as `idsIn` reads it, when the rebuild
 * can't vouch that what the old index held and the new one lacks left the
 * files: the old index held an edit the files lack (a crash), or a file it
 * recorded was loaded from neither the folder nor Aleph's copy. Null when
 * it can, and when the caller gave the text (`loaded` null: a reload's
 * merge holds the index's render). #2031.
 */
export function lastWriteIds(
  local: Pick<LocalState, 'orgFiles' | 'dirty'>,
  loaded: ReadonlyMap<string, string> | null,
  copies: { readAll(paths: Iterable<string>): Map<string, string> },
): ReadonlySet<string> | null {
  if (loaded === null) return null
  const missed = local.orgFiles.some((path) => namedByLayout(path) && !loaded.has(path))
  if (local.dirty !== true && !missed) return null
  return idsIn(joinFolder(copies.readAll(local.orgFiles)).text)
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
      keepRooms(db, local.rooms ?? [])
      keepStays(db, local.stays ?? { held: [], ended: [] })
      keepTakenOut(db, local.takenOut ?? [])
      keepWaits(db, local.waits ?? [])
      keepTheirTrash(db, local.theirTrash ?? [])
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
 * built from the files: graph positions and the layout's, image widths, covers' places, the shared nodes' rooms and
 * stays with the rows moved out of them and the Trash's entries from them, the records of the folder's files (the `.aleph` copies and the org files) and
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
  const rooms = readRoomsIfAny(from)
  const stays = readStaysIfAny(from)
  const takenOut = readTakenOutIfAny(from)
  const waits = readWaits(from)
  const theirTrash = readTheirTrash(from)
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
      keepRooms(db, rooms)
      keepStays(db, stays)
      keepTakenOut(db, takenOut)
      keepWaits(db, waits)
      keepTheirTrash(db, theirTrash)
      for (const [name, r] of records) recordFile(db, name, r.sha256, r.writtenAt, r.stamp)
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
