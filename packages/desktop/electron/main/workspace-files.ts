// The workspace's own copies of what the index keeps beside the org file
// (V2, docs/plans/v2-self-contained-workspace.md): the trash list, the
// graph's node positions and image rows' widths, each a file in the
// folder's `.aleph/`, so a new Mac or a moved folder finds them.
//
//   .aleph/trash.json            { "<block id>": trashedAt }, in ms
//   .aleph/graph-positions.json  { "<node id>": [x, y] }, in whole pixels
//   .aleph/image-widths.json     { "<block id>": { "assets/<file>": px } }
//
// A node is a block or `tag:<name>`. The index keeps each as its working
// copy: about 200 queries read the trash, and the graph and the figures read
// the other two. A file is written whole, as text sorted by key, one key a
// line, through a temporary file renamed over it, so a sync never reads half
// of one and the rename leaves nothing else behind.
//
// The index records each file's hash and time as this Mac last wrote or read
// it (`aleph_file_state`), as it records the org file's (`org-file-state.ts`).
// At every open (`open-workspace.ts`), per file:
//   - as recorded: the index stands, and the file is written if the index
//     moved ahead (Aleph stopped before writing it);
//   - changed since, or never recorded (another Mac, a new Mac, a moved
//     folder): the file wins, and the trash keeps this Mac's entries newer
//     than its last write;
//   - missing: the index stands, and the file is written, unless the copy is
//     empty;
//   - unreadable: the index stands, the failure is logged, and the next write
//     replaces it.
// Before any write, a file changed since it was recorded is reconciled the
// same way first. A read leaves out what the file can't hold: an id that
// isn't a UUID, a number that isn't finite, an anchor in the trash. A file
// with entries and none of them readable is another file's, and unreadable.
// The open reads them as it reads the org file, synchronously, so a file
// iCloud evicted downloads as it is read.

import type { Database } from 'better-sqlite3'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { auditScope } from './audit.js'
import { join } from 'node:path'
import { ANCHOR_IDS } from '@aleph/org'
import { hashText } from './org-file-state.js'
import { SETTINGS_DIR } from './workspace-settings.js'

/** How long after the last change to positions or widths their files wait. */
const LAYOUT_DEBOUNCE_MS = 1000

/** A block in the trash, and when it went. */
export interface TrashRow {
  block_id: string
  trashed_at: number
}

/** A graph node's saved place. */
export interface PositionRow {
  node_id: string
  x: number
  y: number
  updated_at: number
}

/** The width an image in a block was resized to. */
export interface WidthRow {
  block_id: string
  path: string
  width: number
  updated_at: number
}

/** What this Mac last wrote or read of a file. */
export interface FileRecord {
  sha256: string
  writtenAt: number
}

/** A file as a read found it. */
export type Found<R> =
  | { kind: 'missing' }
  | { kind: 'unreadable'; error: unknown }
  | { kind: 'read'; text: string; sha256: string; rows: R[] }

/** One of the three files, and the index's table it copies. */
export interface Copy<R> {
  /** Its name in `.aleph/`. */
  name: string
  /** The rows `raw` holds that read, or null when it isn't this file's shape. */
  parse(raw: unknown, now: number): R[] | null
  /** The file's text for `rows`: those that read, sorted by key, one key a line. */
  render(rows: readonly R[]): string
  /** The index's copy. */
  rows(db: Database): R[]
  key(row: R): string
  same(a: R, b: R): boolean
  put(db: Database): (row: R) => void
  remove(db: Database): (row: R) => void
  /** When the file wins, the index's rows that join it anyway. */
  joins?: (row: R, since: number) => boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ANCHORS = new Set<string>(ANCHOR_IDS)
const EMPTY = '{}\n'
const EMPTY_HASH = hashText(EMPTY)

const isUuid = (id: string): boolean => UUID.test(id)
const isNodeId = (id: string): boolean => isUuid(id) || (id.startsWith('tag:') && id.length > 'tag:'.length)
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isObject = (raw: unknown): raw is Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw)
const byKey = (a: readonly [string, string], b: readonly [string, string]): number =>
  a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0

/** A trash entry a file can hold. */
const trashReads = (id: string, at: unknown): at is number => isUuid(id) && !ANCHORS.has(id) && finite(at)

/** An object with entries of which none read is another file's. */
const unlessForeign = <R>(raw: Record<string, unknown>, rows: R[]): R[] | null =>
  rows.length === 0 && Object.keys(raw).length > 0 ? null : rows

/** `entries` as a file's text: an object, one key a line, sorted. */
function objectText(entries: Array<[string, string]>): string {
  if (entries.length === 0) return EMPTY
  entries.sort(byKey)
  return `{\n${entries.map(([k, v]) => `  ${JSON.stringify(k)}: ${v}`).join(',\n')}\n}\n`
}

export const TRASH: Copy<TrashRow> = {
  name: 'trash.json',
  parse(raw) {
    if (!isObject(raw)) return null
    const rows: TrashRow[] = []
    for (const [id, at] of Object.entries(raw)) {
      if (trashReads(id, at)) rows.push({ block_id: id, trashed_at: Math.round(at) })
    }
    return unlessForeign(raw, rows)
  },
  render: rows =>
    objectText(
      rows.filter(r => trashReads(r.block_id, r.trashed_at)).map(r => [r.block_id, String(Math.round(r.trashed_at))]),
    ),
  rows: db => db.prepare('SELECT block_id, trashed_at FROM trash').all() as TrashRow[],
  key: r => r.block_id,
  same: (a, b) => a.trashed_at === b.trashed_at,
  put: db => {
    const put = db.prepare(
      'INSERT INTO trash (block_id, trashed_at) VALUES (?, ?) ON CONFLICT(block_id) DO UPDATE SET trashed_at = excluded.trashed_at',
    )
    return r => put.run(r.block_id, r.trashed_at)
  },
  remove: db => {
    const remove = db.prepare('DELETE FROM trash WHERE block_id = ?')
    return r => remove.run(r.block_id)
  },
  // What this Mac trashed after it last wrote or read the file.
  joins: (r, since) => r.trashed_at > since,
}

export const POSITIONS: Copy<PositionRow> = {
  name: 'graph-positions.json',
  parse(raw, now) {
    if (!isObject(raw)) return null
    const rows: PositionRow[] = []
    for (const [id, xy] of Object.entries(raw)) {
      if (!isNodeId(id) || !Array.isArray(xy) || xy.length !== 2) continue
      const [x, y] = xy as unknown[]
      if (finite(x) && finite(y)) rows.push({ node_id: id, x: Math.round(x), y: Math.round(y), updated_at: now })
    }
    return unlessForeign(raw, rows)
  },
  render: rows =>
    objectText(
      rows
        .filter(r => isNodeId(r.node_id) && finite(r.x) && finite(r.y))
        .map(r => [r.node_id, `[${Math.round(r.x)}, ${Math.round(r.y)}]`]),
    ),
  rows: db => db.prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions').all() as PositionRow[],
  key: r => r.node_id,
  same: (a, b) => a.x === b.x && a.y === b.y,
  put: db => {
    const put = db.prepare(
      'INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(node_id) DO UPDATE SET x = excluded.x, y = excluded.y, updated_at = excluded.updated_at',
    )
    return r => put.run(r.node_id, r.x, r.y, r.updated_at)
  },
  remove: db => {
    const remove = db.prepare('DELETE FROM graph_node_positions WHERE node_id = ?')
    return r => remove.run(r.node_id)
  },
}

export const WIDTHS: Copy<WidthRow> = {
  name: 'image-widths.json',
  parse(raw, now) {
    if (!isObject(raw)) return null
    const rows: WidthRow[] = []
    for (const [id, paths] of Object.entries(raw)) {
      if (!isUuid(id) || !isObject(paths)) continue
      for (const [path, px] of Object.entries(paths)) {
        if (path !== '' && finite(px)) rows.push({ block_id: id, path, width: Math.round(px), updated_at: now })
      }
    }
    return unlessForeign(raw, rows)
  },
  render(rows) {
    const byBlock = new Map<string, Array<[string, string]>>()
    for (const r of rows) {
      if (!isUuid(r.block_id) || r.path === '' || !finite(r.width)) continue
      const paths = byBlock.get(r.block_id) ?? []
      paths.push([r.path, String(Math.round(r.width))])
      byBlock.set(r.block_id, paths)
    }
    return objectText(
      [...byBlock].map(([id, paths]) => [
        id,
        `{${paths.sort(byKey).map(([path, px]) => `${JSON.stringify(path)}: ${px}`).join(', ')}}`,
      ]),
    )
  },
  rows: db => db.prepare('SELECT block_id, path, width, updated_at FROM asset_widths').all() as WidthRow[],
  key: r => `${r.block_id}\u0000${r.path}`,
  same: (a, b) => a.width === b.width,
  put: db => {
    const put = db.prepare(
      'INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(block_id, path) DO UPDATE SET width = excluded.width, updated_at = excluded.updated_at',
    )
    return r => put.run(r.block_id, r.path, r.width, r.updated_at)
  },
  remove: db => {
    const remove = db.prepare('DELETE FROM asset_widths WHERE block_id = ? AND path = ?')
    return r => remove.run(r.block_id, r.path)
  },
}

// --- the files ----------------------------------------------------------------------

/** A file's text and hash, before it is parsed. */
type Text = { kind: 'missing' } | { kind: 'unreadable'; error: unknown } | { kind: 'text'; text: string; sha256: string }

function readText(folder: string, name: string): Text {
  try {
    const text = readFileSync(join(folder, SETTINGS_DIR, name), 'utf8')
    return { kind: 'text', text, sha256: hashText(text) }
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unreadable', error }
  }
}

function parsed<R>(copy: Copy<R>, found: Text, now: number): Found<R> {
  if (found.kind !== 'text') return found
  let rows: R[] | null
  try {
    rows = copy.parse(JSON.parse(found.text) as unknown, now)
  } catch (error) {
    return { kind: 'unreadable', error }
  }
  if (rows === null) return { kind: 'unreadable', error: new Error('it holds another file’s shape') }
  return { kind: 'read', text: found.text, sha256: found.sha256, rows }
}

/** `copy`'s file in the workspace folder `folder`, as it is now. */
export function readCopy<R>(folder: string, copy: Copy<R>, now: number): Found<R> {
  return parsed(copy, readText(folder, copy.name), now)
}

/** `text` as the file `name` in `.aleph/`, through a temporary file renamed over it. */
export function writeCopyText(folder: string, name: string, text: string): void {
  const dir = join(folder, SETTINGS_DIR)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, name)
  const tmp = `${path}.${process.pid}.tmp`
  try {
    writeFileSync(tmp, text, 'utf8')
    renameSync(tmp, path)
  } catch (err) {
    rmSync(tmp, { force: true })
    throw err
  }
}

// --- the record ---------------------------------------------------------------------

/** What `db` last wrote or read of each file, by name. */
export function readRecords(db: Database): Map<string, FileRecord> {
  try {
    const rows = db.prepare('SELECT name, sha256, written_at FROM aleph_file_state').all() as Array<{
      name: string
      sha256: string
      written_at: number
    }>
    return new Map(rows.map(r => [r.name, { sha256: r.sha256, writtenAt: r.written_at }]))
  } catch {
    // An index from before the record: none.
    return new Map()
  }
}

function record(db: Database, name: string, sha256: string, now: number): void {
  db.prepare(
    'INSERT INTO aleph_file_state (name, sha256, written_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(name) DO UPDATE SET sha256 = excluded.sha256, written_at = excluded.written_at',
  ).run(name, sha256, now)
}

function forget(db: Database, name: string): void {
  db.prepare('DELETE FROM aleph_file_state WHERE name = ?').run(name)
}

// --- the open's rules ---------------------------------------------------------------

/**
 * The rows the index takes for `copy`: its own, unless the file changed since
 * this Mac last wrote or read it, or was never recorded; then the file's,
 * with the index's rows that join it (`Copy.joins`). A missing or unreadable
 * file leaves the index's.
 */
function reconciled<R>(copy: Copy<R>, index: readonly R[], last: FileRecord | null, found: Found<R>): R[] {
  if (found.kind !== 'read' || found.sha256 === last?.sha256) return [...index]
  const since = last?.writtenAt ?? -Infinity
  const rows = new Map(found.rows.map(r => [copy.key(r), r]))
  if (copy.joins !== undefined) for (const r of index) if (copy.joins(r, since)) rows.set(copy.key(r), r)
  return [...rows.values()]
}

/** Bring the index's rows of `copy` to `rows`, touching only what differs. */
function replaceRows<R>(db: Database, copy: Copy<R>, rows: readonly R[]): void {
  const current = new Map(copy.rows(db).map(r => [copy.key(r), r]))
  const next = new Map(rows.map(r => [copy.key(r), r]))
  const put = copy.put(db)
  const remove = copy.remove(db)
  db.transaction(() => {
    for (const [key, r] of current) if (!next.has(key)) remove(r)
    for (const [key, r] of next) {
      const was = current.get(key)
      if (was === undefined || !copy.same(was, r)) put(r)
    }
  })()
}

/** The three files as an open found them. */
export interface FoundCopies {
  trash: Found<TrashRow>
  positions: Found<PositionRow>
  widths: Found<WidthRow>
}

function eachCopy(found: FoundCopies, fn: <R>(copy: Copy<R>, found: Found<R>) => void): void {
  fn(TRASH, found.trash)
  fn(POSITIONS, found.positions)
  fn(WIDTHS, found.widths)
}

/** The three files in `folder`, read for an open; an unreadable one is logged. */
export function readCopies(folder: string, now: number): FoundCopies {
  const found: FoundCopies = {
    trash: readCopy(folder, TRASH, now),
    positions: readCopy(folder, POSITIONS, now),
    widths: readCopy(folder, WIDTHS, now),
  }
  eachCopy(found, (copy, f) => {
    if (f.kind !== 'unreadable') return
    console.error(`[workspace] .aleph/${copy.name} could not be read; the index’s copy stands, and the next write replaces it:`, f.error)
  })
  return found
}

/** What a rebuild carries of the three, and the record of their files. */
export interface LocalCopies {
  trash: TrashRow[]
  positions: PositionRow[]
  assetWidths: WidthRow[]
  records: ReadonlyMap<string, FileRecord>
}

/** The copies a rebuild seeds before its load: the old index's, as the open's rules leave them. */
export function seedCopies(local: LocalCopies, found: FoundCopies): Pick<LocalCopies, 'trash' | 'positions' | 'assetWidths'> {
  const last = (name: string) => local.records.get(name) ?? null
  return {
    trash: reconciled(TRASH, local.trash, last(TRASH.name), found.trash),
    positions: reconciled(POSITIONS, local.positions, last(POSITIONS.name), found.positions),
    assetWidths: reconciled(WIDTHS, local.assetWidths, last(WIDTHS.name), found.widths),
  }
}

/**
 * The open that keeps the index, after its compaction: each copy reconciled
 * with its file in place. False, with nothing changed, when the trash list
 * changes for a block the index holds: that changes what a load builds
 * (whether a linked block's stub is filed in the Library, for one), so the
 * open rebuilds from the reconciled copies.
 */
export function reconcileKept(db: Database, found: FoundCopies): boolean {
  const records = readRecords(db)
  const last = (name: string) => records.get(name) ?? null
  const trash = TRASH.rows(db)
  const nextTrash = reconciled(TRASH, trash, last(TRASH.name), found.trash)
  const was = new Set(trash.map(r => r.block_id))
  const next = new Set(nextTrash.map(r => r.block_id))
  const held = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  for (const id of new Set([...was, ...next])) {
    if (was.has(id) !== next.has(id) && held.get(id) !== undefined) return false
  }
  replaceRows(db, TRASH, nextTrash)
  replaceRows(db, POSITIONS, reconciled(POSITIONS, POSITIONS.rows(db), last(POSITIONS.name), found.positions))
  replaceRows(db, WIDTHS, reconciled(WIDTHS, WIDTHS.rows(db), last(WIDTHS.name), found.widths))
  return true
}

/**
 * The open's last step: a width whose block is in neither the index nor the
 * trash goes; then each file is written where the index's copy differs from
 * it, and recorded. Positions stay for the graph's own prune
 * (`services/graph.ts`). An unreadable file loses its record and waits: the
 * session's first write replaces it.
 */
export function settleCopies(db: Database, folder: string, found: FoundCopies, now: number): void {
  try {
    db.prepare(
      'DELETE FROM asset_widths WHERE block_id NOT IN (SELECT id FROM blocks) AND block_id NOT IN (SELECT block_id FROM trash)',
    ).run()
  } catch (err) {
    console.error('[workspace] the widths of blocks gone could not be dropped:', err)
  }
  eachCopy(found, (copy, f) => {
    try {
      if (f.kind === 'unreadable') {
        forget(db, copy.name)
        return
      }
      const text = copy.render(copy.rows(db))
      if (f.kind === 'read' && f.text === text) {
        record(db, copy.name, f.sha256, now)
      } else if (f.kind === 'missing' && text === EMPTY) {
        // An empty copy with no file makes none.
        forget(db, copy.name)
      } else {
        writeCopyText(folder, copy.name, text)
        record(db, copy.name, hashText(text), now)
      }
    } catch (err) {
      console.error(`[workspace] .aleph/${copy.name} could not be written:`, err)
    }
  })
}

// --- the session's writes -----------------------------------------------------------

/**
 * Write `copy`'s file when the index's copy differs from what this Mac last
 * wrote or read. A file changed since then is reconciled first, as an open
 * reconciles it, `guard` keeping what the session can't change. True once
 * the file is in step; false when it couldn't be, logged.
 */
function writeCopy<R>(
  db: Database,
  folder: string,
  copy: Copy<R>,
  now: number,
  guard?: (next: R[], index: R[]) => R[],
): boolean {
  try {
    const last = readRecords(db).get(copy.name) ?? null
    const index = copy.rows(db)
    let text = copy.render(index)
    if (hashText(text) === (last?.sha256 ?? EMPTY_HASH)) return true
    // Parsed only when it moved off the record.
    const raw = readText(folder, copy.name)
    const found = raw.kind === 'text' && raw.sha256 === last?.sha256 ? raw : parsed(copy, raw, now)
    if (found.kind === 'read' && found.sha256 !== last?.sha256) {
      const next = reconciled(copy, index, last, found)
      replaceRows(db, copy, guard === undefined ? next : guard(next, index))
      text = copy.render(copy.rows(db))
      if (text === found.text) {
        record(db, copy.name, found.sha256, now)
        return true
      }
    } else if (found.kind === 'missing' && text === EMPTY) {
      forget(db, copy.name)
      return true
    } else if (found.kind === 'unreadable') {
      console.error(`[workspace] .aleph/${copy.name} could not be read; the index’s copy replaces it:`, found.error)
    }
    writeCopyText(folder, copy.name, text)
    record(db, copy.name, hashText(text), now)
    return true
  } catch (err) {
    console.error(`[workspace] .aleph/${copy.name} could not be written:`, err)
    return false
  }
}

/**
 * Mid-session, the trash list changes only for blocks the index doesn't
 * hold: a block it holds keeps its place in the list, or out of it, so a
 * reconcile never hides a row on screen, nor brings back one held for undo.
 * The next open settles the rest.
 */
function keepHeld(db: Database, next: TrashRow[], index: TrashRow[]): TrashRow[] {
  const held = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const rows = new Map<string, TrashRow>()
  for (const r of next) if (held.get(r.block_id) === undefined) rows.set(r.block_id, r)
  for (const r of index) if (held.get(r.block_id) !== undefined) rows.set(r.block_id, r)
  return [...rows.values()]
}

/** The function the triggers call, and what each table's change marks. */
const CHANGED = 'aleph_copy_changed'
const HEARD: ReadonlyArray<readonly [table: string, copy: 'trash' | 'layout']> = [
  ['trash', 'trash'],
  ['graph_node_positions', 'layout'],
  ['asset_widths', 'layout'],
]
const EVENTS = ['insert', 'update', 'delete'] as const

/**
 * The files beside a session's index: the trash list, after each save of the
 * org file, since every write to the trash asks for one; graph positions and
 * image widths, a second after their last change. Temporary triggers hear
 * each change, as the org writer's do (`org-sync/org-writer.ts`), and go with
 * the connection. Nothing here throws: a file that can't be written is
 * logged, and tried again at the next write.
 */
export class WorkspaceCopies {
  // Each may differ from its file until it is first checked: the open's own
  // write can fail.
  private trashChanged = true
  private layoutChanged = true
  private timer: NodeJS.Timeout | null = null
  private queued = false
  private closed = false

  constructor(
    private readonly db: Database,
    private readonly folder: string,
  ) {}

  /** Start hearing changes. Call once the open is done. */
  install(): void {
    this.db.function(CHANGED, (copy: unknown) => {
      if (copy === 'trash') this.trashChanged = true
      else this.heardLayout()
    })
    for (const [table, copy] of HEARD) {
      for (const event of EVENTS) {
        this.db.exec(
          `CREATE TEMP TRIGGER IF NOT EXISTS ${CHANGED}_${table}_${event} ` +
            `AFTER ${event.toUpperCase()} ON main.${table} BEGIN SELECT ${CHANGED}('${copy}'); END`,
        )
      }
    }
  }

  /** Write the layout still waiting, and stop hearing; the connection may close after. */
  close(): void {
    this.flushLayout()
    this.closed = true
    if (!this.db.open) return
    for (const [table] of HEARD) {
      for (const event of EVENTS) this.db.exec(`DROP TRIGGER IF EXISTS temp.${CHANGED}_${table}_${event}`)
    }
  }

  /** After a save of the org file: the trash list's file, when the list changed. */
  writeTrash(now: number = Date.now()): void {
    if (!this.trashChanged || this.closed || !this.db.open) return
    const db = this.db
    if (writeCopy(db, this.folder, TRASH, now, (next, index) => keepHeld(db, next, index))) this.trashChanged = false
  }

  /** Graph positions' and image widths' files, when they changed; the wait ends. */
  flushLayout(now: number = Date.now()): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (!this.layoutChanged || this.closed || !this.db.open) return
    const positions = writeCopy(this.db, this.folder, POSITIONS, now)
    const widths = writeCopy(this.db, this.folder, WIDTHS, now)
    if (positions && widths) this.layoutChanged = false
  }

  private heardLayout(): void {
    this.layoutChanged = true
    // The triggers fire once a row: a drag's batch restarts the wait once.
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      if (this.closed) return
      if (this.timer !== null) clearTimeout(this.timer)
      this.timer = setTimeout(() => auditScope('layout-copies', () => this.flushLayout()), LAYOUT_DEBOUNCE_MS)
    })
  }
}

// --- outside Aleph --------------------------------------------------------------------

/**
 * Add `rows` to the trash list in `folder`, for a writer outside Aleph
 * (`scripts/backlog.ts`): the next open, a running Aleph's reload included,
 * lists them. False, with nothing written, when the file can't be read: its
 * list would be lost.
 */
export function addToTrashFile(folder: string, rows: readonly TrashRow[]): boolean {
  if (rows.length === 0) return true
  const found = readCopy(folder, TRASH, Date.now())
  if (found.kind === 'unreadable') return false
  const merged = new Map((found.kind === 'read' ? found.rows : []).map(r => [r.block_id, r]))
  for (const r of rows) merged.set(r.block_id, r)
  writeCopyText(folder, TRASH.name, TRASH.render([...merged.values()]))
  return true
}
