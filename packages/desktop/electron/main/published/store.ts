// published.db: what an instance holds of this person, and the journal of a
// publishing call (the N4 plan's §4.3). A file of its own beside the workspace's
// index, as activity.db is, so no rebuild of the index touches it.
//
// Its schema version is SQLite's `user_version`. One file per migration
// (rule §6), each run once, in order, past the stored version.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { PublicKeyHex, RootState } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { migrateByUserVersion } from '../db/user-version.js'
import { v01 } from './store-v01.js'

const PUBLISHED_DB_FILENAME = 'published.db'

const MIGRATIONS: Array<(db: Db) => void> = [v01]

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
  device: PublicKeyHex
  withheld: boolean
}

export function readReceipts(db: Db, of: Owner): Map<string, Receipt> {
  const rows = statement(db, 'SELECT id, fingerprint, published_at AS publishedAt, device, withheld FROM receipts WHERE domain = ? AND author = ?').all(
    of.domain,
    of.author,
  ) as Array<Omit<Receipt, 'withheld'> & { withheld: number }>
  return new Map(rows.map((row) => [row.id, { ...row, withheld: row.withheld === 1 }]))
}

/** Adds each receipt, or replaces the one at its id. */
export function putReceipts(db: Db, of: Owner, receipts: readonly Receipt[]): void {
  const put = statement(db, 'INSERT OR REPLACE INTO receipts (domain, author, id, fingerprint, published_at, device, withheld) VALUES (?, ?, ?, ?, ?, ?, ?)')
  db.transaction(() => {
    for (const r of receipts) put.run(of.domain, of.author, r.id, r.fingerprint, r.publishedAt, r.device, r.withheld ? 1 : 0)
  })()
}

/** Makes `receipts` the whole of what is kept for this owner, as a read of the instance's list does. */
export function replaceReceipts(db: Db, of: Owner, receipts: readonly Receipt[]): void {
  db.transaction(() => {
    statement(db, 'DELETE FROM receipts WHERE domain = ? AND author = ?').run(of.domain, of.author)
    putReceipts(db, of, receipts)
  })()
}

export function dropReceipts(db: Db, of: Owner, ids: readonly string[]): void {
  const drop = statement(db, 'DELETE FROM receipts WHERE domain = ? AND author = ? AND id = ?')
  db.transaction(() => {
    for (const id of ids) drop.run(of.domain, of.author, id)
  })()
}

/** The blocks that went public with the node `root`. */
export function readMembers(db: Db, root: string): string[] {
  return statement(db, 'SELECT id FROM members WHERE root = ?', { pluck: true }).all(root) as string[]
}

/** Every block that went public with any node, each once. */
export function readAllMembers(db: Db): string[] {
  return statement(db, 'SELECT DISTINCT id FROM members', { pluck: true }).all() as string[]
}

/** The published nodes the block `id` went public with. */
export function rootsHolding(db: Db, id: string): string[] {
  return statement(db, 'SELECT root FROM members WHERE id = ?', { pluck: true }).all(id) as string[]
}

/** Makes `ids` the blocks of the node `root`. An id given twice is kept once. */
export function setMembers(db: Db, root: string, ids: readonly string[]): void {
  const put = statement(db, 'INSERT OR IGNORE INTO members (root, id) VALUES (?, ?)')
  db.transaction(() => {
    statement(db, 'DELETE FROM members WHERE root = ?').run(root)
    for (const id of ids) put.run(root, id)
  })()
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

/** Forgets the node and which blocks went public with it. */
export function dropRoot(db: Db, root: string): void {
  db.transaction(() => {
    setMembers(db, root, [])
    statement(db, 'DELETE FROM roots WHERE root = ?').run(root)
  })()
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
