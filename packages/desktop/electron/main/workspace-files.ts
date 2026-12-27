// The workspace's own copies of what the index keeps beside the org file
// (V2, docs/plans/v2-self-contained-workspace.md): image rows' widths, covers'
// places and the workspace's settings, each a file in the folder's `.aleph/`, so a new Mac or
// a moved folder finds them. The trash has a file of its own since EA4,
// `.aleph/trash.org` (`workspace-trash.ts`), and the Graph's places 64 since
// EA14d's part 5, `.aleph/graph-places/` (`graph-places.ts`), which the
// session's writer here drives.
//
//   .aleph/image-widths.json     { "<block id>": { "assets/<file>": px } }
//   .aleph/cover-positions.json  { "<block id>": { "assets/<file>": 0 to 100 } }
//                                (docs/plans/page-icons-and-covers.md, 3b)
//   .aleph/settings.json         the workspace's settings, once a session
//                                keeps them in its index (EA13c)
//
// The index keeps each as its working copy: the figures read them. A file is written whole, as
// text sorted by key, one key a line, through a temporary file renamed over
// it, so a sync never reads half of one and the rename leaves nothing else
// behind.
//
// The index records each file's hash, size and time as this Mac last wrote or
// read it (`aleph_file_state`), as it records the org file's (`org-file-state.ts`).
// At every open (`open-workspace.ts`), per file, one at the size and time
// recorded being as recorded with no read, here or online only (#1423, `lookAt`):
//   - as recorded: the index stands, and the file is written if the index
//     moved ahead (Aleph stopped before writing it);
//   - changed since, or never recorded (another Mac, a new Mac, a moved
//     folder): the file wins;
//   - missing: the index stands, and the file is written, unless the copy is
//     empty;
//   - unreadable: the index stands, the failure is logged, and the next write
//     replaces it;
//   - kept online only (#1400, iCloud's placeholder beside it): the index
//     stands, its record stays, Aleph asks for it, and nothing writes it until
//     it is back.
// Before any write, a file changed since it was recorded is reconciled the
// same way first. A read leaves out what the file can't hold: an id that
// isn't a UUID, a number that isn't finite. A file with entries and none of
// them readable is another file's, and unreadable.
// A window's check of the settings file, at its boot and its focus, takes it
// by these rules while the session runs (`checkSettings`, backlog #1403),
// reading it only when its size or time moved since the last check.
// The settings file's entries are its keys: one with keys and none of them
// naming a setting is another file's (`readSettingsFileJson`, backlog #1367).
// The open reads them as it reads the org file, synchronously; a file whose
// bytes are online only is away, and downloaded by a read of its own (#1399).
//
// With other computers in the folder (EA13c, docs/plans/ea13-devices-in-sync.md,
// §9), the document holds positions and widths, and the files are its
// projection, written by the computer that writes the org files alone. A
// file changed to a version a computer named (`CopyRules`) is recorded as
// read, its rows arriving by that computer's log; a change nobody named is
// an edit made by hand, which the writer reads as above and any other
// computer leaves to it.

import type { Database } from 'better-sqlite3'
import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { settingsEqual, type WorkspaceSettings, now as clockNow } from '@aleph/shared'
import { auditScope } from './audit.js'
import { dirname, join } from 'node:path'
import { hashText } from './org-file-state.js'
import { quoteIdent } from './db/sql.js'
import { mustHoldHome, readFolderFile, stampsOf, whereFileIs, type OrgFileStamp } from './workspace-folder.js'
import {
  SETTINGS_DIR,
  readSettingsFileJson,
  settingsFileText,
  settingsOfRows,
  settingsRows,
  type SettingRow,
} from './workspace-settings.js'
import { statement } from './db/statements.js'

/** How long after the last change to positions or widths their files wait. */
const LAYOUT_DEBOUNCE_MS = 1000

/** A graph node's own place, which a rebuild of the index carries. */
interface PositionRow {
  node_id: string
  x: number
  y: number
  updated_at: number
}

/** A number kept for an image in a block, in the column `C`: its width, or a cover's place. */
type ImageRow<C extends string> = { block_id: string; path: string; updated_at: number } & Record<C, number>

/** The width an image in a block was resized to. */
type WidthRow = ImageRow<'width'>

/** Where a cover's band stands on its picture, from 0 (its top) to 100 (its bottom). */
type CoverPositionRow = ImageRow<'y'>

/** What this Mac last wrote or read of a file. */
export interface FileRecord {
  sha256: string
  writtenAt: number
  /** The file's size and time with the bytes the hash is of (#1423). A row from before they were kept has none, nor has a file that changed as it was read: the next open reads it. */
  stamp?: OrgFileStamp
}

/** A file as a read found it. */
export type Found<R> =
  | { kind: 'missing' }
  | { kind: 'unreadable'; error: unknown }
  | { kind: 'read'; text: string; sha256: string; rows: R[]; stamp?: OrgFileStamp }
  | Away

/** A file left unread, at the size and time of its record (#1423): the index holds what it says, and nobody asked whether its bytes are online only. */
export interface Recorded {
  kind: 'recorded'
  sha256: string
  stamp: OrgFileStamp
}

/** A file as an open found it: read, or left unread as recorded. */
type Look<R> = Found<R> | Recorded

/** A file a sync service keeps online only (#1400, #1399): it stands for the file, unread. The index's copy stands, its record stays, Aleph asks for it, and nothing writes over it until it is back. */
interface Away {
  kind: 'away'
  code: string
}

/** How a file changed since this computer last wrote or read it is taken when other computers share the folder (EA13c). */
export interface CopyRules {
  /** Whether a computer that writes the files named the copy `name` with `sha256`: its write, recorded as read. */
  named(name: string, sha256: string): boolean
  /** Another computer writes the files now: a change nobody named is left to it, and nothing is written. */
  leave: boolean
}

/** A changed file a computer named, or one left to the computer that writes the files: the index's rows stand. */
interface Held { kind: 'held'; sha256: string; named: boolean; stamp?: OrgFileStamp }

/** `found` as `rules` take it: held where a computer named it, or another computer writes the files. */
function heldBy<R>(name: string, found: Look<R>, last: FileRecord | null, rules: CopyRules | undefined): Look<R> | Held {
  if (rules === undefined || found.kind !== 'read' || found.sha256 === last?.sha256) return found
  const held = { kind: 'held', sha256: found.sha256, ...withStamp(found.stamp) } as const
  if (rules.named(name, found.sha256)) return { ...held, named: true }
  return rules.leave ? { ...held, named: false } : found
}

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
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const EMPTY = '{}\n'
const EMPTY_HASH = hashText(EMPTY)

const isUuid = (id: string): boolean => UUID.test(id)
export const isNodeId = (id: string): boolean => isUuid(id) || (id.startsWith('tag:') && id.length > 'tag:'.length)
export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isObject = (raw: unknown): raw is Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw)
const byKey = (a: readonly [string, string], b: readonly [string, string]): number =>
  a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0

/** An object with entries of which none read is another file's. */
const unlessForeign = <R>(raw: Record<string, unknown>, rows: R[]): R[] | null =>
  rows.length === 0 && Object.keys(raw).length > 0 ? null : rows

/** `entries` as a file's text: an object, one key a line, sorted. */
export function objectText(entries: Array<[string, string]>): string {
  if (entries.length === 0) return EMPTY
  entries.sort(byKey)
  return `{\n${entries.map(([k, v]) => `  ${JSON.stringify(k)}: ${v}`).join(',\n')}\n}\n`
}

/**
 * The copy of a table that keeps a number per image in a block (`table`'s
 * `column`), as `{ "<block id>": { "<path>": n } }`, each number as `keep`
 * leaves it: an image's width, a cover's place.
 */
function perImageCopy<C extends string>(name: string, table: string, column: C, keep: (n: number) => number): Copy<ImageRow<C>> {
  const row = (block_id: string, path: string, n: number, updated_at: number) =>
    ({ block_id, path, updated_at, [column]: keep(n) }) as ImageRow<C>
  return {
    name,
    parse(raw, now) {
      if (!isObject(raw)) return null
      const rows: Array<ImageRow<C>> = []
      for (const [id, paths] of Object.entries(raw)) {
        if (!isUuid(id) || !isObject(paths)) continue
        for (const [path, n] of Object.entries(paths)) {
          if (path !== '' && finite(n)) rows.push(row(id, path, n, now))
        }
      }
      return unlessForeign(raw, rows)
    },
    render(rows) {
      const byBlock = new Map<string, Array<[string, string]>>()
      for (const r of rows) {
        const n: number = r[column]
        if (!isUuid(r.block_id) || r.path === '' || !finite(n)) continue
        const paths = byBlock.get(r.block_id) ?? []
        paths.push([r.path, String(keep(n))])
        byBlock.set(r.block_id, paths)
      }
      return objectText(
        [...byBlock].map(([id, paths]) => [
          id,
          `{${paths.sort(byKey).map(([path, n]) => `${JSON.stringify(path)}: ${n}`).join(', ')}}`,
        ]),
      )
    },
    rows: db => db.prepare(`SELECT block_id, path, ${quoteIdent(column)}, updated_at FROM ${quoteIdent(table)}`).all() as Array<ImageRow<C>>,
    key: r => `${r.block_id}\u0000${r.path}`,
    same: (a, b) => a[column] === b[column],
    put: db => {
      const put = db.prepare(
        `INSERT INTO ${quoteIdent(table)} (block_id, path, ${quoteIdent(column)}, updated_at) VALUES (?, ?, ?, ?) ` +
          `ON CONFLICT(block_id, path) DO UPDATE SET ${quoteIdent(column)} = excluded.${quoteIdent(column)}, updated_at = excluded.updated_at`,
      )
      return r => put.run(r.block_id, r.path, r[column], r.updated_at)
    },
    remove: db => {
      const remove = db.prepare(`DELETE FROM ${quoteIdent(table)} WHERE block_id = ? AND path = ?`)
      return r => remove.run(r.block_id, r.path)
    },
  }
}

export const WIDTHS = perImageCopy('image-widths.json', 'asset_widths', 'width', Math.round)

/** A cover's place, to a tenth of a percent, within its band's range (`node-looks.ts`). */
export const COVER_POSITIONS = perImageCopy('cover-positions.json', 'cover_positions', 'y', n => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10)

/** The workspace's settings (EA13c): a row a setting, the file as `workspace-settings.ts` writes it. */
const SETTINGS_COPY: Copy<SettingRow> = {
  name: 'settings.json',
  parse(raw, now) {
    const settings = readSettingsFileJson(raw)
    return settings === null ? null : settingsRows(settings, now)
  },
  render: rows => settingsFileText(settingsOfRows(rows)),
  rows: db => db.prepare('SELECT key, value, updated_at FROM workspace_settings').all() as SettingRow[],
  key: r => r.key,
  same: (a, b) => a.value === b.value,
  put: db => {
    const put = db.prepare(
      'INSERT INTO workspace_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    )
    return r => put.run(r.key, r.value, r.updated_at)
  },
  remove: db => {
    const remove = db.prepare('DELETE FROM workspace_settings WHERE key = ?')
    return r => remove.run(r.key)
  },
}

// --- the files ----------------------------------------------------------------------

/** A file's text and hash, before it is parsed, with its size and time when they stood through the read. */
export type FoundText = { kind: 'missing' } | { kind: 'unreadable'; error: unknown } | { kind: 'text'; text: string; sha256: string; stamp?: OrgFileStamp } | Away

const withStamp = (stamp: OrgFileStamp | null | undefined): { stamp?: OrgFileStamp } => (stamp ? { stamp: { size: stamp.size, mtimeMs: stamp.mtimeMs } } : {})

const sameStamp = (a: OrgFileStamp | undefined, b: OrgFileStamp | undefined): boolean => a?.size === b?.size && a?.mtimeMs === b?.mtimeMs

/** `stamp`, taken before `bytes` bytes were read of `file`, when the file still stands so: one that changed meanwhile has no size and time to record beside what was read. */
export function stoodThrough(file: string, stamp: OrgFileStamp, bytes: number): OrgFileStamp | null {
  try {
    const now = statSync(file, { throwIfNoEntry: false })
    return bytes === stamp.size && now?.size === stamp.size && now.mtimeMs === stamp.mtimeMs ? stamp : null
  } catch {
    // why: a file that won't say how it stands is recorded with no size and time, and the next open reads it.
    return null
  }
}

/** Whether the file `name` stands at the size and time of `record`: one `stat`, and no read. */
export function asRecorded(folder: string, name: string, record: FileRecord | null | undefined): boolean {
  if (record?.stamp === undefined) return false
  const place = whereFileIs(join(folder, SETTINGS_DIR, name), record.stamp)
  return place.kind === 'here' && place.asRecorded === true
}

/** The file `name` as an open looks at it (#1423): left unread at the size and time of `record`, whose hash it has then; else read (`readText`). */
export function lookAt(folder: string, name: string, record: FileRecord | null | undefined): FoundText | Recorded {
  return record?.stamp !== undefined && asRecorded(folder, name, record) ? { kind: 'recorded', sha256: record.sha256, stamp: record.stamp } : readText(folder, name)
}

/** The file `name` in `folder`'s `.aleph/`, as it is now. One a sync service keeps online only, its placeholder beside it (iCloud's on macOS 13, Nextcloud's, ownCloud's), is away with the service's code (#1400, #1942). */
export function readText(folder: string, name: string): FoundText {
  const file = join(folder, SETTINGS_DIR, name)
  const read = readFolderFile(file)
  if (read.kind === 'away') return { kind: 'away', code: read.code }
  if (read.kind !== 'read') return read
  const text = read.bytes.toString('utf8')
  return { kind: 'text', text, sha256: hashText(text), ...withStamp(stoodThrough(file, read.stamp, read.bytes.length)) }
}

function parsed<R>(copy: Copy<R>, found: FoundText, now: number): Found<R>
function parsed<R>(copy: Copy<R>, found: FoundText | Recorded, now: number): Look<R>
function parsed<R>(copy: Copy<R>, found: FoundText | Recorded, now: number): Look<R> {
  if (found.kind !== 'text') return found
  let rows: R[] | null
  try {
    rows = copy.parse(JSON.parse(found.text) as unknown, now)
  } catch (error) {
    // why: the failure is the answer, 'unreadable' with its error, which each caller handles by its kind.
    return { kind: 'unreadable', error }
  }
  if (rows === null) return { kind: 'unreadable', error: new Error('it holds another file’s shape') }
  return { kind: 'read', text: found.text, sha256: found.sha256, rows, ...withStamp(found.stamp) }
}

/** `copy`'s file in the workspace folder `folder`, as it is now. */
export function readCopy<R>(folder: string, copy: Copy<R>, now: number): Found<R> {
  return parsed(copy, readText(folder, copy.name), now)
}

/** `text` as the file `name` in `.aleph/`, through a temporary file renamed over it; refused where `folder` no longer holds `home.org` (#1694). Its size and time, which the rename keeps: taken before it, they are of these bytes whatever is written over them next. */
export function writeCopyText(folder: string, name: string, text: string): OrgFileStamp {
  mustHoldHome(folder)
  const path = join(folder, SETTINGS_DIR, name)
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  try {
    writeFileSync(tmp, text, 'utf8')
    const { size, mtimeMs } = statSync(tmp)
    renameSync(tmp, path)
    return { size, mtimeMs }
  } catch (err) {
    rmSync(tmp, { force: true })
    throw err
  }
}

// --- the record ---------------------------------------------------------------------

/** What `db` last wrote or read of each file, by name. Every column is asked for by `*`: an index another build made may lack the sizes and times. */
export function readRecords(db: Database): Map<string, FileRecord> {
  try {
    const rows = statement(db, 'SELECT * FROM aleph_file_state').all() as Array<{
      name: string
      sha256: string
      written_at: number
      size?: number | null
      mtime_ms?: number | null
    }>
    return new Map(
      rows.map(({ name, sha256, written_at: writtenAt, size, mtime_ms: mtimeMs }) => [
        name,
        { sha256, writtenAt, ...(typeof size === 'number' && typeof mtimeMs === 'number' ? { stamp: { size, mtimeMs } } : {}) },
      ]),
    )
  } catch (err) {
    // why: an index from before migration 11 has no record, which reads as nothing written; any other failure is printed, since every copy then reads as unknown.
    if (!(err instanceof Error && err.message.includes('no such table'))) console.error('[org] the record of the .aleph files could not be read:', err)
    return new Map()
  }
}

/** Record `sha256` as what this Mac last wrote or read of `name`, at the size and time `stamp`: those of the bytes written or read, never of a file nobody read. Without one, the next open reads the file. */
export function recordFile(db: Database, name: string, sha256: string, now: number, stamp?: OrgFileStamp | null): void {
  statement(
    db,
    'INSERT INTO aleph_file_state (name, sha256, written_at, size, mtime_ms) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(name) DO UPDATE SET sha256 = excluded.sha256, written_at = excluded.written_at, size = excluded.size, mtime_ms = excluded.mtime_ms',
  ).run(name, sha256, now, stamp?.size ?? null, stamp?.mtimeMs ?? null)
}

/**
 * `found`, a file `last` says something of, recorded where that lacks it:
 * another hash at `now`, or the hash recorded at another size and time, which
 * keeps the time it was written (`FileRecord.writtenAt`). Nothing is written
 * for a file as recorded.
 */
export function keepRecord(db: Database, name: string, last: FileRecord | null | undefined, found: { sha256: string; stamp?: OrgFileStamp }, now: number): void {
  if (last?.sha256 !== found.sha256) recordFile(db, name, found.sha256, now, found.stamp)
  else if (found.stamp !== undefined && !sameStamp(last.stamp, found.stamp)) recordFile(db, name, last.sha256, last.writtenAt, found.stamp)
}

/** Forget what this Mac knew of `name`: its next write replaces it. */
export function forgetFile(db: Database, name: string): void {
  statement(db, 'DELETE FROM aleph_file_state WHERE name = ?').run(name)
}

// --- the open's rules ---------------------------------------------------------------

/**
 * The rows the index takes for `copy`: its own, unless the file changed since
 * this Mac last wrote or read it, or was never recorded; then the file's. A
 * missing or unreadable file leaves the index's.
 */
function reconciled<R>(index: readonly R[], last: FileRecord | null, found: Look<R> | Held): R[] {
  if (found.kind !== 'read' || found.sha256 === last?.sha256) return [...index]
  return [...found.rows]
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
  widths: Look<WidthRow>
  covers: Look<CoverPositionRow>
  settings: Look<SettingRow>
}

function eachCopy(found: FoundCopies, fn: <R>(copy: Copy<R>, found: Look<R>) => void): void {
  fn(WIDTHS, found.widths)
  fn(COVER_POSITIONS, found.covers)
  fn(SETTINGS_COPY, found.settings)
}

/** The three files in `folder`, read for an open but for those as `records` has them; an unreadable one is logged. */
export function readCopies(folder: string, now: number, records?: ReadonlyMap<string, FileRecord>): FoundCopies {
  const look = <R>(copy: Copy<R>) => parsed(copy, lookAt(folder, copy.name, records?.get(copy.name)), now)
  const found: FoundCopies = { widths: look(WIDTHS), covers: look(COVER_POSITIONS), settings: look(SETTINGS_COPY) }
  eachCopy(found, (copy, f) => {
    if (f.kind !== 'unreadable') return
    console.error(`[workspace] .aleph/${copy.name} could not be read; the index’s copy stands, and the next write replaces it:`, f.error)
  })
  return found
}

/** What a rebuild carries of the copies, the graph's own places, and the record of the folder's files. */
export interface LocalCopies {
  /** A node's own place, a drag's, which the shared document keeps: the old index's (EA14d, part 5). */
  positions: PositionRow[]
  assetWidths: WidthRow[]
  /** None from an index made before covers' places were kept in it. */
  coverPositions: CoverPositionRow[]
  /** None from an index made before the settings were kept in it. */
  settings: SettingRow[]
  records: ReadonlyMap<string, FileRecord>
}

/** The copies a rebuild seeds before its load: the old index's, as the open's rules leave them. */
export function seedCopies(local: LocalCopies, found: FoundCopies, rules?: CopyRules): Pick<LocalCopies, 'positions' | 'assetWidths' | 'coverPositions' | 'settings'> {
  const last = (name: string) => local.records.get(name) ?? null
  const held = <R>(copy: Copy<R>, f: Look<R>) => heldBy(copy.name, f, last(copy.name), rules)
  return {
    positions: [...local.positions],
    assetWidths: reconciled(local.assetWidths, last(WIDTHS.name), held(WIDTHS, found.widths)),
    coverPositions: reconciled(local.coverPositions, last(COVER_POSITIONS.name), held(COVER_POSITIONS, found.covers)),
    settings: reconciled(local.settings, last(SETTINGS_COPY.name), held(SETTINGS_COPY, found.settings)),
  }
}

/** The open that keeps the index, after its compaction: each copy reconciled with its file in place. */
export function reconcileKept(db: Database, found: FoundCopies, rules?: CopyRules): void {
  const records = readRecords(db)
  const last = (name: string) => records.get(name) ?? null
  const take = <R>(copy: Copy<R>, f: Look<R>) => {
    replaceRows(db, copy, reconciled(copy.rows(db), last(copy.name), heldBy(copy.name, f, last(copy.name), rules)))
  }
  eachCopy(found, take)
}

/** What an open records of a file it read before it settles it: one another computer named, as read, and one as recorded, at the size and time it has now. */
function keepFound<R>(db: Database, name: string, last: FileRecord | null, f: Look<R> | Held, now: number): void {
  if (f.kind === 'held' && f.named) keepRecord(db, name, last, f, now)
  if (f.kind === 'read' && f.sha256 === last?.sha256) keepRecord(db, name, last, f, now)
}

/**
 * The open's last step: a width or a cover's place whose block the index no longer holds goes
 * (a trashed block keeps its rows since EA4); then each file is written
 * where the index's copy differs from it, and recorded. An unreadable file loses its
 * record and waits: the session's first write replaces it. A file a
 * computer named is recorded as read; with another computer writing the
 * files, none is written (EA13c). One left unread as recorded is written as
 * a session writes it (`writeCopy`), so it is read before the index's copy,
 * moved ahead of it, goes over it, and a file away by now waits.
 */
export function settleCopies(db: Database, folder: string, found: FoundCopies, now: number, rules?: CopyRules): void {
  try {
    db.prepare('DELETE FROM asset_widths WHERE block_id NOT IN (SELECT id FROM blocks)').run()
    db.prepare('DELETE FROM cover_positions WHERE block_id NOT IN (SELECT id FROM blocks)').run()
  } catch (err) {
    console.error('[workspace] the widths and covers’ places of blocks gone could not be dropped:', err)
  }
  const records = readRecords(db)
  eachCopy(found, (copy, looked) => {
    try {
      const last = records.get(copy.name) ?? null
      if (looked.kind === 'recorded') {
        // Recorded into an index that lacks the record, a rebuilt one; written where the index's copy moved ahead of it.
        keepRecord(db, copy.name, last, looked, now)
        if (rules?.leave !== true) writeCopy(db, folder, copy, now, { named: (name, sha256) => rules?.named(name, sha256) === true, wrote: () => {} })
        return
      }
      const f = heldBy(copy.name, looked, last, rules)
      keepFound(db, copy.name, last, f, now)
      // A copy kept online only keeps its record, and waits (#1400).
      if (rules?.leave === true || f.kind === 'held' || f.kind === 'away') return
      if (f.kind === 'unreadable') {
        forgetFile(db, copy.name)
        return
      }
      const text = copy.render(copy.rows(db))
      if (f.kind === 'read' && f.text === text) {
        // A file already recorded at this text is left recorded as it is: the open writes nothing for it.
        if (last?.sha256 !== f.sha256) recordFile(db, copy.name, f.sha256, now, f.stamp)
      } else if (f.kind === 'missing' && text === EMPTY) {
        // An empty copy with no file makes none.
        forgetFile(db, copy.name)
      } else {
        const stamp = writeCopyText(folder, copy.name, text)
        recordFile(db, copy.name, hashText(text), now, stamp)
      }
    } catch (err) {
      console.error(`[workspace] .aleph/${copy.name} could not be written:`, err)
    }
  })
}

// --- the session's writes -----------------------------------------------------------

/** The record of the file `at.name` once `raw` is taken: another computer's write that `role` names is recorded as read at `at.now` (EA13c); else `last`. */
function namedRecord(
  db: Database,
  at: { name: string; now: number },
  raw: FoundText,
  last: FileRecord | null,
  role: { named(name: string, sha256: string): boolean } | undefined,
): FileRecord | null {
  if (raw.kind !== 'text' || raw.sha256 === last?.sha256 || role?.named(at.name, raw.sha256) !== true) return last
  recordFile(db, at.name, raw.sha256, at.now, raw.stamp)
  return { sha256: raw.sha256, writtenAt: at.now }
}

/**
 * Write `copy`'s file when the index's copy differs from what this Mac last
 * wrote or read. A file changed since then is reconciled first, as an open
 * reconciles it. True once the file is in step; false when it couldn't be,
 * logged.
 */
function writeCopy<R>(
  db: Database,
  folder: string,
  copy: Copy<R>,
  now: number,
  role?: { named(name: string, sha256: string): boolean; wrote(name: string, sha256: string): void },
): boolean {
  try {
    let last = readRecords(db).get(copy.name) ?? null
    const index = copy.rows(db)
    let text = copy.render(index)
    if (hashText(text) === (last?.sha256 ?? EMPTY_HASH)) return true
    // Parsed only when it moved off the record.
    const raw = readText(folder, copy.name)
    // A copy kept online only is written by the first write once it is back (#1400).
    if (raw.kind === 'away') return false
    // Another computer's write (EA13c): recorded as read, its rows in the index by its log.
    last = namedRecord(db, { name: copy.name, now }, raw, last, role)
    if (raw.kind === 'text' && raw.sha256 === last?.sha256 && text === raw.text) return true
    const found = raw.kind === 'text' && raw.sha256 === last?.sha256 ? raw : parsed(copy, raw, now)
    if (found.kind === 'read' && found.sha256 !== last?.sha256) {
      replaceRows(db, copy, reconciled(index, last, found))
      text = copy.render(copy.rows(db))
      if (text === found.text) {
        recordFile(db, copy.name, found.sha256, now, found.stamp)
        role?.wrote(copy.name, found.sha256)
        return true
      }
    } else if (found.kind === 'missing' && text === EMPTY) {
      forgetFile(db, copy.name)
      return true
    } else if (found.kind === 'unreadable') {
      console.error(`[workspace] .aleph/${copy.name} could not be read; the index’s copy replaces it:`, found.error)
    }
    const stamp = writeCopyText(folder, copy.name, text)
    recordFile(db, copy.name, hashText(text), now, stamp)
    role?.wrote(copy.name, hashText(text))
    return true
  } catch (err) {
    console.error(`[workspace] .aleph/${copy.name} could not be written:`, err)
    return false
  }
}

/** The function the triggers call, and what each table's change marks. */
const CHANGED = 'aleph_copy_changed'
const HEARD = ['asset_widths', 'cover_positions', 'workspace_settings'] as const
const EVENTS = ['insert', 'update', 'delete'] as const

/** The Graph's places' 64 files (`graph-places.ts`), as the copies' writer drives them. */
export interface PlacesFiles {
  install(): void
  /** Whether a group waits for its file. */
  changed(): boolean
  flush(): void
  /** What waits, written at once: the close. */
  flushNow(): void
  /** The role taken: every group checked against its file. */
  taken(): void
  /** The files another computer or a hand changed, taken: the groups taken. */
  check(): number[]
  close(): void
}

/**
 * The files beside a session's index: image widths, covers' places, the settings and the
 * Graph's places, a second after their last change. Temporary triggers hear
 * each change, as the org writer's do (`org-sync/org-writer.ts`), and go
 * with the connection. Nothing here throws: a file that can't be written is
 * logged, and tried again at the next write.
 */
export class WorkspaceCopies {
  // They may differ from their files until first checked: the open's own
  // write can fail.
  private layoutChanged = true
  private timer: NodeJS.Timeout | null = null
  private queued = false
  private closed = false
  private readonly places: PlacesFiles | null
  /** The settings' file's size and time as the last check left it; null until a check, and after one found it kept online only. */
  private settingsSeen: string | null = null

  constructor(
    private readonly db: Database,
    private readonly folder: string,
    /** With other computers in the folder (EA13c): whether this one writes the files, what the writers named, and each write named. */
    private readonly role?: {
      writes(): boolean
      named(name: string, sha256: string): boolean
      wrote(name: string, sha256: string): void
      /** A large write of your own runs in slices (EA15b part 3): the files wait for its end, since writing one records it in the index. */
      paused?(): boolean
    },
    /** The Graph's places' files, told when a change is heard; none in tests that write no places. */
    places?: (heard: () => void) => PlacesFiles,
  ) {
    this.places = places?.(() => { this.heardLayout() }) ?? null
  }

  /** Start hearing changes. Call once the open is done. */
  install(): void {
    this.places?.install()
    if (this.places?.changed() === true) this.heardLayout()
    this.db.function(CHANGED, () => { this.heardLayout() })
    for (const table of HEARD) {
      for (const event of EVENTS) {
        this.db.exec(
          `CREATE TEMP TRIGGER IF NOT EXISTS ${CHANGED}_${table}_${event} ` +
            `AFTER ${event.toUpperCase()} ON main.${table} BEGIN SELECT ${CHANGED}(); END`,
        )
      }
    }
  }

  /** Write the layout still waiting, and stop hearing; the connection may close after. */
  close(): void {
    this.flushLayout()
    this.places?.close()
    this.closed = true
    if (!this.db.open) return
    for (const table of HEARD) {
      for (const event of EVENTS) this.db.exec(`DROP TRIGGER IF EXISTS temp.${CHANGED}_${table}_${event}`)
    }
  }

  /** Image widths', covers' places', the settings' and the Graph's places' files, when they changed; the wait ends. Another computer writing the files, they wait for this one to take the role. */
  flushLayout(now: number = clockNow()): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (!this.layoutChanged || this.closed || !this.db.open) return
    // The places' texts are made off the main process; they mark the groups ahead while another computer writes.
    this.places?.flush()
    if (this.role !== undefined && !this.role.writes()) return
    const widths = writeCopy(this.db, this.folder, WIDTHS, now, this.role)
    const covers = writeCopy(this.db, this.folder, COVER_POSITIONS, now, this.role)
    const settings = writeCopy(this.db, this.folder, SETTINGS_COPY, now, this.role)
    if (widths && covers && settings && this.places?.changed() !== true) this.layoutChanged = false
  }

  /** The places' files, at the close or a switch: written now. */
  flushPlacesNow(): void {
    if (!this.closed && this.db.open) this.places?.flushNow()
  }

  /** The places' files another computer or a hand changed, taken (EA14d, part 5): the groups taken. */
  checkPlaces(): number[] {
    if (this.closed || !this.db.open) return []
    return this.places?.check() ?? []
  }

  /**
   * The settings' file checked now, as a window boots or takes focus (EA13c,
   * backlog #1403): an edit made in it by hand reaches the index as an open
   * takes it, on the computer that writes the files. The file is read only
   * when its size or time moved since the last check, or, at the first, is
   * not the record's (#1423). The index's settings
   * before the check when it changed them; else null.
   */
  checkSettings(now: number = clockNow()): WorkspaceSettings | null {
    if (this.closed || !this.db.open || (this.role !== undefined && !this.role.writes())) return null
    try {
      const path = join(SETTINGS_DIR, SETTINGS_COPY.name)
      const at = stampsOf(this.folder, [path]).get(path)
      const stamp = at === undefined ? 'missing' : `${String(at.size)}:${String(at.mtimeMs)}`
      if (stamp === this.settingsSeen) return null
      if (at !== undefined && sameStamp(readRecords(this.db).get(SETTINGS_COPY.name)?.stamp, at)) {
        this.settingsSeen = stamp
        return null
      }
      const found = readCopy(this.folder, SETTINGS_COPY, now)
      // A file kept online only keeps its size and time once it is back: the next check reads it again (#1399, #1400).
      this.settingsSeen = found.kind === 'away' ? null : stamp
      return this.takeSettings(found, now)
    } catch (err) {
      console.error(`[workspace] .aleph/${SETTINGS_COPY.name} could not be checked:`, err)
      return null
    }
  }

  /** `found` taken by the open's rules, in the session (`checkSettings`): the index's settings before, when they changed. */
  private takeSettings(found: Found<SettingRow>, now: number): WorkspaceSettings | null {
    const name = SETTINGS_COPY.name
    const last = readRecords(this.db).get(name) ?? null
    const role = this.role
    const f = heldBy(name, found, last, role === undefined ? undefined : { named: (n, sha) => role.named(n, sha), leave: false })
    if (f.kind === 'held') {
      // Another computer's write (EA13c): recorded as read, its rows in the index by its log.
      recordFile(this.db, name, f.sha256, now, f.stamp)
      return null
    }
    if (f.kind === 'missing' || f.kind === 'unreadable') {
      // The index stands, and the write a second later puts its copy back, as after an open; an empty copy with no file makes none.
      forgetFile(this.db, name)
      this.heardLayout()
      return null
    }
    if (f.kind !== 'read') return null
    if (f.sha256 === last?.sha256) {
      keepRecord(this.db, name, last, f, now)
      return null
    }
    const was = settingsOfRows(SETTINGS_COPY.rows(this.db))
    replaceRows(this.db, SETTINGS_COPY, f.rows)
    recordFile(this.db, name, f.sha256, now, f.stamp)
    const rows = SETTINGS_COPY.rows(this.db)
    // The file's text is the index's: named as written. Else (keys Aleph doesn't know, another layout) the index's text is written a second later.
    if (SETTINGS_COPY.render(rows) === f.text) role?.wrote(name, f.sha256)
    else this.heardLayout()
    return settingsEqual(settingsOfRows(rows), was) ? null : was
  }

  /** The role taken (EA13c): the files are checked against the index at once. */
  taken(): void {
    this.places?.taken()
    this.layoutChanged = true
    this.flushLayout()
  }

  private heardLayout(): void {
    this.layoutChanged = true
    // The triggers fire once a row: a drag's batch restarts the wait once.
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      if (this.closed) return
      this.armLayout()
    })
  }

  /** The layout's files, a wait from now; a wait that ends while the session holds them back starts again. */
  private armLayout(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => { auditScope('layout-copies', () => {
      if (!this.closed && this.role?.paused?.() === true) { this.armLayout(); return }
      this.flushLayout()
    }) }, LAYOUT_DEBOUNCE_MS)
  }
}
