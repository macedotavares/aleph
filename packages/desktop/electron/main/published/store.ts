// published.db: what an instance holds of this person, and the journal of a
// publishing call (the N4 plan's §4.3). A file of its own beside the workspace's
// index, as activity.db is, so no rebuild of the index touches it.
//
// Its schema version is SQLite's `user_version`. One file per migration
// (rule §6), each run once, in order, past the stored version.
//
// A read or a write of a list that grows with a node, or with everything the
// person published, runs in units (units.ts): a read a page of rows at a
// time, a write a transaction a unit, so either holds the main process one
// unit at a stretch. A node's members are read in one statement, which a
// node of 10,000 rows answers in 4 ms. A write's order leaves every state
// between two units one the next read of the instance's list puts right:
// receipts are a copy of that list, and a node's members are added before the
// ones it no longer holds are dropped. The writes that run in units take turns
// on one line per file (`inLine`), in the order they were asked for, so two
// never run unit by unit among each other: the keeper's first write of a
// node's members runs beside the publishing calls, which take turns of their
// own in the service's queue.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { PublicKeyHex, RootState, Takedown } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { migrateByUserVersion } from '../db/user-version.js'
import { v01 } from './store-v01.js'
import { v02 } from './store-v02.js'
import { eachInUnits, writeInUnits } from './units.js'

const PUBLISHED_DB_FILENAME = 'published.db'

const MIGRATIONS: Array<(db: Db) => void> = [v01, v02]

/** Open (creating if needed) the publishing cache in the index folder `dir`. */
export function openPublishedDb(dir: string): Db {
  mkdirSync(dir, { recursive: true })
  const db = new Database(join(dir, PUBLISHED_DB_FILENAME))
  db.pragma('journal_mode = WAL')
  // Nearly all of it is a cache of the instance, and a commit that waits on the
  // disk would sit on the write that marks a published node changed.
  db.pragma('synchronous = NORMAL')
  migrateByUserVersion(db, MIGRATIONS)
  return db
}

/** Whose blocks: a person's key on one instance. */
export interface Owner {
  domain: string
  author: PublicKeyHex
}

/** One block as the instance holds it. */
export interface Receipt {
  id: string
  fingerprint: string
  publishedAt: string
  /** The held body's edited time, which the comparison builds it with (diff.ts). */
  updatedAt: string
  device: PublicKeyHex
  withheld: boolean
  /** The node whose takedown covers it (docs/plans/takedown.md), or null. */
  takenDown: string | null
}

const RECEIPT =
  'SELECT id, fingerprint, published_at AS publishedAt, updated_at AS updatedAt, device, withheld, taken_down AS takenDown FROM receipts WHERE domain = ? AND author = ?'
type ReceiptRow = Omit<Receipt, 'withheld'> & { withheld: number }
/** How many rows, or ids, one statement of a read in units takes. */
const PAGE = 1000

function addRows(out: Map<string, Receipt>, rows: readonly ReceiptRow[]): void {
  for (const row of rows) out.set(row.id, { ...row, withheld: row.withheld === 1 })
}

/** The pages `read` answers, each the rows past the last one's id, until one comes back short. */
function* pages(read: (after: string) => ReceiptRow[]): Generator<ReceiptRow[]> {
  for (let after = ''; ; ) {
    const rows = read(after)
    yield rows
    const last = rows.at(-1)
    if (last === undefined || rows.length < PAGE) return
    after = last.id
  }
}

function* slices<T>(list: readonly T[]): Generator<T[]> {
  for (let at = 0; at < list.length; at += PAGE) yield list.slice(at, at + PAGE)
}

/** Every receipt kept for this owner, read a page at a time in units. */
export async function readReceipts(db: Db, of: Owner): Promise<Map<string, Receipt>> {
  const page = statement(db, `${RECEIPT} AND id > ? ORDER BY id LIMIT ?`)
  const out = new Map<string, Receipt>()
  await eachInUnits(
    pages((after) => page.all(of.domain, of.author, after, PAGE) as ReceiptRow[]),
    (rows) => {
      addRows(out, rows)
    },
  )
  return out
}

/** The receipts at `ids` alone, read by id a page of ids at a time in units: a node's, without the rest of what the person published. */
export async function readReceiptsAt(db: Db, of: Owner, ids: readonly string[]): Promise<Map<string, Receipt>> {
  const at = statement(db, `${RECEIPT} AND id IN (SELECT value FROM json_each(?))`)
  const out = new Map<string, Receipt>()
  await eachInUnits(slices(ids), (some) => {
    addRows(out, at.all(of.domain, of.author, JSON.stringify(some)) as ReceiptRow[])
  })
  return out
}

/** Whether the instance holds `id` for this owner and doesn't withhold it: one look-up by id, for a link a read meets. */
const lines = new WeakMap<Db, Promise<unknown>>()

/** Runs `write` once every write asked for before it on `db` has ended. */
function inLine<T>(db: Db, write: () => Promise<T>): Promise<T> {
  const next = (lines.get(db) ?? Promise.resolve()).then(write)
  lines.set(
    db,
    next.catch(() => {
      // why: the caller of this write gets its failure; the line only waits for it to end.
    }),
  )
  return next
}

export function holdsPublished(db: Db, of: Owner, id: string): boolean {
  return statement(db, 'SELECT 1 FROM receipts WHERE domain = ? AND author = ? AND id = ? AND withheld = 0').get(of.domain, of.author, id) !== undefined
}

/** Adds each receipt, or replaces the one at its id, in units. */
export function putReceipts(db: Db, of: Owner, receipts: readonly Receipt[]): Promise<void> {
  return inLine(db, () => putAll(db, of, receipts))
}

async function putAll(db: Db, of: Owner, receipts: readonly Receipt[]): Promise<void> {
  const put = statement(
    db,
    'INSERT OR REPLACE INTO receipts (domain, author, id, fingerprint, published_at, updated_at, device, withheld, taken_down) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  await writeInUnits(db, receipts, (r) => {
    put.run(of.domain, of.author, r.id, r.fingerprint, r.publishedAt, r.updatedAt, r.device, r.withheld ? 1 : 0, r.takenDown)
  })
}

/**
 * Makes `receipts` the whole of what is kept for this owner, as a read of the
 * instance's list does, in units: each listed receipt is put first and each
 * kept one the list leaves out dropped after, so no unit leaves the owner with
 * none.
 */
export function replaceReceipts(db: Db, of: Owner, receipts: readonly Receipt[]): Promise<void> {
  return inLine(db, async () => {
    const listed = new Set(receipts.map((r) => r.id))
    const kept = [...(await readReceipts(db, of)).keys()]
    await putAll(db, of, receipts)
    await dropAll(
      db,
      of,
      kept.filter((id) => !listed.has(id)),
    )
  })
}

/** Makes `takedowns` the whole of what is kept for this owner: what the operator took down, as the instance lists it. */
export function replaceTakedowns(db: Db, of: Owner, takedowns: readonly Takedown[]): void {
  const put = statement(db, 'INSERT INTO takedowns (domain, author, node, taken_down_at, reason) VALUES (?, ?, ?, ?, ?)')
  db.transaction(() => {
    statement(db, 'DELETE FROM takedowns WHERE domain = ? AND author = ?').run(of.domain, of.author)
    for (const one of takedowns) put.run(of.domain, of.author, one.node, one.taken_down_at, one.reason)
  })()
}

/** The takedown that covers `id`: of the node itself, public or not, or of the one its receipt says it went with. Null with none. */
export function takedownOf(db: Db, of: Owner, id: string): Takedown | null {
  const row = statement(
    db,
    `SELECT node, taken_down_at, reason FROM takedowns WHERE domain = @domain AND author = @author
       AND node IN (@id, (SELECT taken_down FROM receipts WHERE domain = @domain AND author = @author AND id = @id))
     ORDER BY node = @id DESC LIMIT 1`,
  ).get({ domain: of.domain, author: of.author, id })
  return (row as Takedown | undefined) ?? null
}

/** Drops the receipts at `ids`, in units. */
export function dropReceipts(db: Db, of: Owner, ids: readonly string[]): Promise<void> {
  return inLine(db, () => dropAll(db, of, ids))
}

async function dropAll(db: Db, of: Owner, ids: readonly string[]): Promise<void> {
  const drop = statement(db, 'DELETE FROM receipts WHERE domain = ? AND author = ? AND id = ?')
  await writeInUnits(db, ids, (id) => {
    drop.run(of.domain, of.author, id)
  })
}

/** The blocks that went public with the node `root`. */
export function readMembers(db: Db, root: string): string[] {
  return statement(db, 'SELECT id FROM members WHERE root = ?', { pluck: true }).all(root) as string[]
}

/** Every block that went public with any node, each once. */
export function readAllMembers(db: Db): string[] {
  return statement(db, 'SELECT DISTINCT id FROM members', { pluck: true }).all() as string[]
}

/** Every block that went public, with the node it went with: what the keeper holds in memory, read once as it starts. */
export function readMembership(db: Db): Array<[root: string, id: string]> {
  return statement(db, 'SELECT root, id FROM members', { raw: true }).all() as Array<[string, string]>
}

/**
 * The nodes `of` published on its instance that the block `id` went public
 * with. A node published on another instance holds no copy on this one, so
 * it keeps nothing public here (no code may assume a single instance).
 */
export function rootsHolding(db: Db, of: Owner, id: string): string[] {
  return statement(db, 'SELECT m.root FROM members m JOIN roots r ON r.root = m.root WHERE m.id = ? AND r.domain = ? AND r.author = ?', {
    pluck: true,
  }).all(id, of.domain, of.author) as string[]
}

/**
 * Makes `ids` the blocks of the node `root`, in units: the new ones are added
 * first and the ones it no longer holds dropped after, so between two units
 * the node holds every block it held before or holds now. An id given twice
 * is kept once.
 */
export function setMembers(db: Db, root: string, ids: readonly string[]): Promise<void> {
  return inLine(db, () => writeMembers(db, root, ids))
}

/**
 * Makes `ids` the blocks of the node `root` when, at the write's turn, the
 * node is still published and holds none: the keeper's write for a node whose
 * blocks the cache didn't know. False, with nothing written, when a call
 * wrote the node's blocks first or took the node down.
 */
export function setFirstMembers(db: Db, root: string, ids: readonly string[]): Promise<boolean> {
  return inLine(db, async () => {
    if (readRoot(db, root) === null || statement(db, 'SELECT 1 FROM members WHERE root = ? LIMIT 1').get(root) !== undefined) return false
    await writeMembers(db, root, ids)
    return true
  })
}

async function writeMembers(db: Db, root: string, ids: readonly string[]): Promise<void> {
  const before = new Set(readMembers(db, root))
  const after = new Set(ids)
  const put = statement(db, 'INSERT OR IGNORE INTO members (root, id) VALUES (?, ?)')
  const drop = statement(db, 'DELETE FROM members WHERE root = ? AND id = ?')
  await writeInUnits(
    db,
    [...after].filter((id) => !before.has(id)),
    (id) => {
      put.run(root, id)
    },
  )
  await writeInUnits(
    db,
    [...before].filter((id) => !after.has(id)),
    (id) => {
      drop.run(root, id)
    },
  )
}

/** A published node as it was last known. */
export interface Root extends Owner {
  root: string
  title: string
  state: RootState
  publishedAt: string | null
  checkedAt: number | null
}

const ROOT = 'SELECT root, domain, author, title, state, published_at AS publishedAt, checked_at AS checkedAt FROM roots'

export function readRoot(db: Db, root: string): Root | null {
  return (statement(db, `${ROOT} WHERE root = ?`).get(root) as Root | undefined) ?? null
}

export function readRoots(db: Db): Root[] {
  return statement(db, `${ROOT} ORDER BY root`).all() as Root[]
}

/** Adds the node, or replaces what was kept of it. */
export function putRoot(db: Db, r: Root): void {
  statement(db, 'INSERT OR REPLACE INTO roots (root, domain, author, title, state, published_at, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    r.root,
    r.domain,
    r.author,
    r.title,
    r.state,
    r.publishedAt,
    r.checkedAt,
  )
}

export function setRootState(db: Db, root: string, state: RootState): void {
  statement(db, 'UPDATE roots SET state = ? WHERE root = ?').run(state, root)
}

/** Marks each of `roots` changed, in one statement whatever their number: what a write that named one of their blocks costs (4.6). */
export function markChanged(db: Db, roots: readonly string[]): void {
  statement(db, "UPDATE roots SET state = 'changed' WHERE root IN (SELECT value FROM json_each(?))").run(JSON.stringify(roots))
}

/** What a read of the node found: its state against the instance, its title, and when it was read. */
export function settleRoot(db: Db, root: string, found: { state: RootState; title: string; checkedAt: number }): void {
  statement(db, 'UPDATE roots SET state = ?, title = ?, checked_at = ? WHERE root = ?').run(found.state, found.title, found.checkedAt, root)
}

/** Forgets the node and which blocks went public with it: its blocks in units, then the node. */
export function dropRoot(db: Db, root: string): Promise<void> {
  return inLine(db, async () => {
    await writeMembers(db, root, [])
    statement(db, 'DELETE FROM roots WHERE root = ?').run(root)
  })
}

/** A publishing call that is running or was cut short. `ids` are those the instance has stored in it. */
export interface JournalEntry extends Owner {
  seq: number
  root: string
  kind: 'publish' | 'unpublish'
  ids: string[]
  startedAt: number
}

/** Writes the row of a call before its first request, and answers its number. */
export function startJournal(db: Db, entry: Omit<JournalEntry, 'seq' | 'ids'>): number {
  const { lastInsertRowid } = statement(db, "INSERT INTO journal (root, domain, author, kind, ids, started_at) VALUES (?, ?, ?, ?, '[]', ?)").run(
    entry.root,
    entry.domain,
    entry.author,
    entry.kind,
    entry.startedAt,
  )
  return Number(lastInsertRowid)
}

export function setJournalIds(db: Db, seq: number, ids: readonly string[]): void {
  statement(db, 'UPDATE journal SET ids = ? WHERE seq = ?').run(JSON.stringify(ids), seq)
}

/** The calls not yet settled, the oldest first. */
export function readJournal(db: Db): JournalEntry[] {
  const rows = statement(db, 'SELECT seq, root, domain, author, kind, ids, started_at AS startedAt FROM journal ORDER BY seq').all() as Array<
    Omit<JournalEntry, 'ids'> & { ids: string }
  >
  return rows.map((row) => ({ ...row, ids: JSON.parse(row.ids) as string[] }))
}

export function dropJournal(db: Db, seq: number): void {
  statement(db, 'DELETE FROM journal WHERE seq = ?').run(seq)
}
