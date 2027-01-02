// remote.db: the cache of other people's published nodes (the N5 plan's §4.3).
// A file of its own beside the workspace's index, as published.db is, made at
// the first look at a reference, and nothing in it is the reader's: deleting it
// loses nothing, since the next look reads the instance again.
//
// The author of a node can be hostile, so the reader's own limits hold here
// (`remote-limits.ts`). Only a block that passed its check keeps its bytes. A
// block over `BLOCK_BYTES_MOST` keeps the verdict alone. A node keeps
// `NODE_BLOCKS_MOST` blocks and `NODE_BYTES_MOST` bytes, and past one author's
// share or everyone's the node looked at longest ago goes (`makeRoom`).
//
// A write that grows with a node runs in pieces (`published/units.ts`), a
// transaction a piece, so it never holds the main process for long, and the
// writes in pieces take turns on one line (`inLine`), so two never run among each
// other. After every piece a node's counts and an author's total agree with the
// blocks, and a block is stored while at least one node keeps it. A piece that
// never runs leaves the cache with fewer blocks than a read brought, or with
// some it need not keep, and neither shows: the node's rows count as read only
// once all of them are in, and a row no list leads to is never drawn.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ALL_BYTES_MOST,
  AUTHOR_BYTES_MOST,
  BLOCK_BYTES_MOST,
  DOCUMENT_BYTES_MOST,
  NODE_BLOCKS_MOST,
  NODE_BYTES_MOST,
  type PublicKeyHex,
  type RemoteReference,
  type RemoteState,
  type SignedBlock,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import { migrateByUserVersion } from '../db/user-version.js'
import { inLine, nextUnit, writeInUnits } from '../published/units.js'
import { v01 } from './store-v01.js'

const REMOTE_DB_FILENAME = 'remote.db'

const MIGRATIONS: Array<(db: Db) => void> = [v01]

/** Open (creating if needed) the cache of other people's nodes in the index folder `dir`. */
export function openRemoteDb(dir: string): Db {
  mkdirSync(dir, { recursive: true })
  const db = new Database(join(dir, REMOTE_DB_FILENAME))
  db.pragma('journal_mode = WAL')
  // All of it can be read again, so a commit need not wait on the disk.
  db.pragma('synchronous = NORMAL')
  migrateByUserVersion(db, MIGRATIONS)
  return db
}

/** One block as a read brought it: its bytes when it passed the check, and the check's verdict alone when it did not. */
export type ReadBlock = { id: string; state: 'shown'; signed: string; fingerprint: string } | { id: string; state: Exclude<RemoteState, 'shown'> }

/** A block as the cache holds it. `signed` is the signed block as received, held only when `state` is `shown`. */
export interface KeptBlock {
  id: string
  signed: string | null
  fingerprint: string | null
  state: RemoteState
  readAt: number
}

const BLOCK = 'SELECT b.id, b.signed, b.fingerprint, b.state, b.read_at AS readAt FROM'

/** The ids of the rows a kept block lists. */
function childIds(signed: string | null): string[] {
  return signed === null ? [] : ((JSON.parse(signed) as SignedBlock).block.children ?? [])
}

export function blockOf(db: Db, author: PublicKeyHex, id: string): KeptBlock | null {
  return (statement(db, `${BLOCK} blocks b WHERE b.author = ? AND b.id = ?`).get(author, id) as KeptBlock | undefined) ?? null
}

/** The kept rows under block `id`, in the order it lists them. A row the cache holds nothing of is left out. */
export function childrenOf(db: Db, author: PublicKeyHex, id: string): KeptBlock[] {
  const ids = childIds(blockOf(db, author, id)?.signed ?? null)
  // `CROSS JOIN` holds SQLite to the list's order of search, one look-up a row, where it would read all of the author's blocks.
  return statement(db, `${BLOCK} json_each(?) j CROSS JOIN blocks b ON b.author = ? AND b.id = j.value ORDER BY j.key`).all(
    JSON.stringify(ids),
    author,
  ) as KeptBlock[]
}

function addTotal(db: Db, author: PublicKeyHex, bytes: number): void {
  if (bytes === 0) return
  statement(db, 'INSERT INTO totals (author, bytes) VALUES (?, ?) ON CONFLICT (author) DO UPDATE SET bytes = bytes + excluded.bytes').run(author, bytes)
}

/** The bytes of the blocks kept for `author`, or for everyone. */
export function keptBytes(db: Db, author?: PublicKeyHex): number {
  if (author === undefined) return statement(db, 'SELECT coalesce(sum(bytes), 0) FROM totals', { pluck: true }).get() as number
  return (statement(db, 'SELECT bytes FROM totals WHERE author = ?', { pluck: true }).get(author) as number | undefined) ?? 0
}

const holds = (db: Db, author: PublicKeyHex, node: string, block: string): boolean =>
  statement(db, 'SELECT 1 FROM members WHERE author = ? AND node = ? AND block = ?').get(author, node, block) !== undefined

/** Each block the node keeps under its own, with its fingerprint, or its state when it isn't shown, in the order of their ids. */
export function keptUnder(db: Db, node: { author: PublicKeyHex; id: string }): Array<[string, string]> {
  return statement(
    db,
    `SELECT b.id, coalesce(b.fingerprint, b.state) FROM members m JOIN blocks b ON b.author = m.author AND b.id = m.block
     WHERE m.author = ? AND m.node = ? AND m.block <> ? ORDER BY b.id`,
    { raw: true },
  ).all(node.author, node.id, node.id) as Array<[string, string]>
}

/** Whether the node a reference names keeps `block`, which a read of the rows under that block then counts against. */
export const keeps = (db: Db, node: { author: PublicKeyHex; id: string }, block: string): boolean => holds(db, node.author, node.id, block)

const isHeld = (db: Db, author: PublicKeyHex, block: string): boolean =>
  statement(db, 'SELECT 1 FROM members WHERE author = ? AND block = ? LIMIT 1').get(author, block) !== undefined

const nodesHolding = (db: Db, author: PublicKeyHex, block: string): string[] =>
  statement(db, 'SELECT node FROM members WHERE author = ? AND block = ?', { pluck: true }).all(author, block) as string[]

function hold(db: Db, author: PublicKeyHex, node: string, block: string, size: number): void {
  statement(db, 'INSERT INTO members (author, node, block) VALUES (?, ?, ?)').run(author, node, block)
  statement(db, 'UPDATE nodes SET blocks = blocks + 1, bytes = bytes + ? WHERE author = ? AND id = ?').run(size, author, node)
}

function letGo(db: Db, author: PublicKeyHex, node: string, block: string, size: number): void {
  statement(db, 'DELETE FROM members WHERE author = ? AND node = ? AND block = ?').run(author, node, block)
  statement(db, 'UPDATE nodes SET blocks = blocks - 1, bytes = bytes - ? WHERE author = ? AND id = ?').run(size, author, node)
}

/** Whether `node` can keep one more block of `size` bytes. */
function fits(db: Db, author: PublicKeyHex, node: string, size: number): boolean {
  const kept = statement(db, 'SELECT blocks, bytes FROM nodes WHERE author = ? AND id = ?').get(author, node) as { blocks: number; bytes: number }
  return kept.blocks < NODE_BLOCKS_MOST && kept.bytes + size <= NODE_BYTES_MOST
}

/** Counts a block's new size against every node that keeps it. One it would put over its limit lets it go. */
function carry(db: Db, author: PublicKeyHex, block: string, was: number, size: number): void {
  if (size === was) return
  for (const node of nodesHolding(db, author, block)) {
    const bytes = statement(db, 'SELECT bytes FROM nodes WHERE author = ? AND id = ?', { pluck: true }).get(author, node) as number
    if (bytes - was + size > NODE_BYTES_MOST) letGo(db, author, node, block, was)
    else statement(db, 'UPDATE nodes SET bytes = bytes + ? WHERE author = ? AND id = ?').run(size - was, author, node)
  }
}

interface Entry {
  signed: string | null
  size: number
  fingerprint: string | null
  state: RemoteState
}

/** What is kept of a block: its bytes when it passed its check and is not over the size a block may have. */
function entryOf(read: ReadBlock): Entry {
  if (read.state !== 'shown') return { signed: null, size: 0, fingerprint: null, state: read.state }
  const size = Buffer.byteLength(read.signed)
  if (size > BLOCK_BYTES_MOST) return { signed: null, size: 0, fingerprint: null, state: 'too-large' }
  return { signed: read.signed, size, fingerprint: read.fingerprint, state: 'shown' }
}

interface Written {
  /** The node keeps the block's bytes. */
  kept: boolean
  /** The node took no more blocks. */
  full: boolean
  /** The block lists fewer of the rows it listed before. */
  shrunk: boolean
}

/** Whether a block now lists fewer of the rows it listed before. */
function lostAChild(was: string | null, is: string | null): boolean {
  if (was === is) return false
  const listed = new Set(childIds(is))
  return childIds(was).some((id) => !listed.has(id))
}

/** Writes one block read for `node`. Once a node is full it takes no new block, and brings the ones it keeps up to date. */
function writeBlock(db: Db, node: RemoteReference, read: ReadBlock, { full, at }: { full: boolean; at: number }): Written {
  const { author } = node
  const entry = entryOf(read)
  const old = statement(db, 'SELECT signed, size FROM blocks WHERE author = ? AND id = ?').get(author, read.id) as Pick<Entry, 'signed' | 'size'> | undefined
  if (old) carry(db, author, read.id, old.size, entry.size)
  let held = holds(db, author, node.id, read.id)
  let filled = full
  if (!held) {
    filled ||= !fits(db, author, node.id, entry.size)
    if (!filled) {
      hold(db, author, node.id, read.id, entry.size)
      held = true
    }
  }
  const stays = held || isHeld(db, author, read.id)
  if (stays) {
    statement(db, 'INSERT OR REPLACE INTO blocks (author, id, signed, size, fingerprint, read_at, state) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      author,
      read.id,
      entry.signed,
      entry.size,
      entry.fingerprint,
      at,
      entry.state,
    )
  } else if (old) statement(db, 'DELETE FROM blocks WHERE author = ? AND id = ?').run(author, read.id)
  addTotal(db, author, (stays ? entry.size : 0) - (old?.size ?? 0))
  return { kept: held && entry.signed !== null, full: filled, shrunk: stays && old !== undefined && lostAChild(old.signed, entry.signed) }
}

/** How many ids one statement of a drop takes: a few milliseconds' work. */
const IDS_AT_ONCE = 200

/**
 * Lets `node` go of the blocks at `ids`, which it keeps, deleting those no other
 * node keeps, in pieces. Answers the bytes freed.
 */
async function letGoOf(db: Db, author: PublicKeyHex, node: string, ids: readonly string[]): Promise<number> {
  const batches = Array.from({ length: Math.ceil(ids.length / IDS_AT_ONCE) }, (_, n) => ids.slice(n * IDS_AT_ONCE, (n + 1) * IDS_AT_ONCE))
  const sized = statement(db, 'SELECT coalesce(sum(b.size), 0) FROM json_each(?) j CROSS JOIN blocks b ON b.author = ? AND b.id = j.value', { pluck: true })
  const remove = statement(
    db,
    `DELETE FROM blocks WHERE author = ? AND id IN (SELECT value FROM json_each(?))
       AND NOT EXISTS (SELECT 1 FROM members m WHERE m.author = blocks.author AND m.block = blocks.id AND m.node <> ?)
     RETURNING size`,
    { pluck: true },
  )
  const leave = statement(db, 'DELETE FROM members WHERE author = ? AND node = ? AND block IN (SELECT value FROM json_each(?))')
  const count = statement(db, 'UPDATE nodes SET blocks = blocks - ?, bytes = bytes - ? WHERE author = ? AND id = ?')
  let freed = 0
  await writeInUnits(db, batches, (batch) => {
    const list = JSON.stringify(batch)
    const bytes = sized.get(list, author) as number
    const gone = (remove.all(author, list, node) as number[]).reduce((sum, size) => sum + size, 0)
    leave.run(author, node, list)
    count.run(batch.length, bytes, author, node)
    addTotal(db, author, -gone)
    freed += gone
  })
  return freed
}

/** Lets `node` go of the blocks its root no longer leads to, such as rows its author took away. `CROSS JOIN` walks from each row reached, where SQLite would read every member at each step. */
async function prune(db: Db, author: PublicKeyHex, node: string): Promise<void> {
  const lost = statement(
    db,
    `WITH RECURSIVE reached (id) AS (
       SELECT ?
       UNION
       SELECT k.value FROM reached r
         CROSS JOIN members m ON m.author = ? AND m.node = ? AND m.block = r.id
         CROSS JOIN blocks b ON b.author = m.author AND b.id = m.block
         CROSS JOIN json_each(b.signed, '$.block.children') k
     )
     SELECT m.block FROM members m WHERE m.author = ? AND m.node = ? AND m.block NOT IN (SELECT id FROM reached)`,
    { pluck: true },
  ).all(node, author, node, author, node) as string[]
  await letGoOf(db, author, node, lost)
}

/**
 * Keeps the blocks a read brought for the node a reference names, in the order
 * given, and answers how many of their bytes the node keeps and whether it took
 * no more. A node that isn't kept yet is added, still being read.
 */
export function putBlocks(db: Db, node: RemoteReference, blocks: readonly ReadBlock[], at: number): Promise<{ kept: number; full: boolean }> {
  return inLine(db, async () => {
    statement(db, "INSERT OR IGNORE INTO nodes (author, id, domain, state, looked_at) VALUES (?, ?, ?, 'reading', ?)").run(
      node.author,
      node.id,
      node.domain,
      at,
    )
    let kept = 0
    let full = false
    const stale = new Set<string>()
    await writeInUnits(db, blocks, (read) => {
      const written = writeBlock(db, node, read, { full, at })
      full = written.full
      if (written.kept) kept += 1
      if (written.shrunk) for (const holder of nodesHolding(db, node.author, read.id)) stale.add(holder)
    })
    for (const holder of stale) await prune(db, node.author, holder)
    return { kept, full }
  })
}

/** A node a reference names, as the cache keeps it. */
export interface KeptNode extends RemoteReference {
  state: RemoteState
  /** When an instance last answered for it. */
  readAt: number | null
  /** The date of an unpublishing or of a leaving. */
  since: string | null
  treeReadAt: number | null
  lookedAt: number
  /** The blocks kept for it, and their bytes. */
  blocks: number
  bytes: number
}

/** What a read found of a node. A `readAt` or `treeReadAt` left out keeps the stored one. `since` goes with the state. */
export type NodeFound = RemoteReference & { state: RemoteState; readAt?: number; since?: string; treeReadAt?: number }

/** Adds the node, looked at `at`, or brings up to date what was kept of it. */
export function putNode(db: Db, found: NodeFound, at: number): void {
  statement(
    db,
    `INSERT INTO nodes (author, id, domain, state, read_at, since, tree_read_at, looked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (author, id) DO UPDATE SET domain = excluded.domain, state = excluded.state, since = excluded.since,
       read_at = coalesce(excluded.read_at, read_at), tree_read_at = coalesce(excluded.tree_read_at, tree_read_at)`,
  ).run(found.author, found.id, found.domain, found.state, found.readAt ?? null, found.since ?? null, found.treeReadAt ?? null, at)
}

export function nodeOf(db: Db, author: PublicKeyHex, id: string): KeptNode | null {
  const row = statement(
    db,
    `SELECT author, id, domain, state, read_at AS readAt, since, tree_read_at AS treeReadAt, looked_at AS lookedAt, blocks, bytes
     FROM nodes WHERE author = ? AND id = ?`,
  ).get(author, id) as KeptNode | undefined
  return row ?? null
}

/** Marks the node looked at, which keeps it from going first. */
export function touchNode(db: Db, author: PublicKeyHex, id: string, at: number): void {
  statement(db, 'UPDATE nodes SET looked_at = ? WHERE author = ? AND id = ?').run(at, author, id)
}

/** What the cache knows of an author. The claim, the card and the release are the signed documents as received. */
export interface KeptAuthor {
  author: PublicKeyHex
  domain: string
  handle: string | null
  name: string | null
  claim: string | null
  card: string | null
  release: string | null
  movedTo: string | null
  readAt: number
}

/** A document no larger than one may be, or nothing. */
const withinLimit = (text: string | null): string | null => (text !== null && Buffer.byteLength(text) > DOCUMENT_BYTES_MOST ? null : text)

/** Adds the author, or replaces what was kept of them. A claim or a card too large to keep takes the handle or the name it vouches for with it. */
export function putAuthor(db: Db, kept: KeptAuthor): void {
  const claim = withinLimit(kept.claim)
  const card = withinLimit(kept.card)
  statement(
    db,
    'INSERT OR REPLACE INTO authors (author, domain, handle, name, claim, card, release, moved_to, read_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    kept.author,
    kept.domain,
    claim === kept.claim ? kept.handle : null,
    card === kept.card ? kept.name : null,
    claim,
    card,
    withinLimit(kept.release),
    kept.movedTo,
    kept.readAt,
  )
}

export function authorOf(db: Db, author: PublicKeyHex): KeptAuthor | null {
  const row = statement(
    db,
    'SELECT author, domain, handle, name, claim, card, release, moved_to AS movedTo, read_at AS readAt FROM authors WHERE author = ?',
  ).get(author) as KeptAuthor | undefined
  return row ?? null
}

/** Keeps what an instance answered for a signing computer: its removal, or none. A removal is final, so one once kept stays. */
export function putRemoval(db: Db, signer: { person: PublicKeyHex; device: PublicKeyHex }, removal: string | null, at: number): void {
  statement(
    db,
    `INSERT INTO removals (person, device, removal, read_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (person, device) DO UPDATE SET removal = coalesce(excluded.removal, removal), read_at = excluded.read_at`,
  ).run(signer.person, signer.device, removal, at)
}

/** The removal kept for a signing computer, with when it was asked for, or null when it never was. */
export function removalOf(db: Db, person: PublicKeyHex, device: PublicKeyHex): { removal: string | null; readAt: number } | null {
  const row = statement(db, 'SELECT removal, read_at AS readAt FROM removals WHERE person = ? AND device = ?').get(person, device)
  return (row as { removal: string | null; readAt: number } | undefined) ?? null
}

const membersOf = (db: Db, author: PublicKeyHex, node: string): string[] =>
  statement(db, 'SELECT block FROM members WHERE author = ? AND node = ?', { pluck: true }).all(author, node) as string[]

/** The states in which the author or the instance withdrew the node, whose text then goes at once. */
export const WITHDRAWN: ReadonlySet<RemoteState> = new Set(['unpublished', 'withheld', 'taken-down', 'left'])

/**
 * Forgets the text of a withdrawn node (`WITHDRAWN`, which its row shows none of
 * from the moment the state is kept): the blocks only it keeps go, and the node
 * itself stays with its state, so its row shows that state's line. A block
 * another node keeps stays until that node's next read lets it go. A node a read
 * found again before this had its turn on the line keeps what that read brought.
 */
export function dropNodeText(db: Db, author: PublicKeyHex, id: string): Promise<void> {
  return inLine(db, async () => {
    const node = nodeOf(db, author, id)
    if (node !== null && WITHDRAWN.has(node.state)) await letGoOf(db, author, id, membersOf(db, author, id))
  })
}

/**
 * Forgets a node with the blocks only it keeps, and its author once no node of
 * theirs is left. Answers the bytes freed. It counts as never read from the first
 * piece on, so a look that comes before the last one reads it again.
 */
async function dropNode(db: Db, author: PublicKeyHex, id: string): Promise<number> {
  statement(db, "UPDATE nodes SET state = 'reading', since = NULL, read_at = NULL, tree_read_at = NULL WHERE author = ? AND id = ?").run(author, id)
  const freed = await letGoOf(db, author, id, membersOf(db, author, id))
  db.transaction(() => {
    statement(db, 'DELETE FROM nodes WHERE author = ? AND id = ?').run(author, id)
    if (statement(db, 'SELECT 1 FROM nodes WHERE author = ? LIMIT 1').get(author) !== undefined) return
    statement(db, 'DELETE FROM totals WHERE author = ?').run(author)
    statement(db, 'DELETE FROM authors WHERE author = ?').run(author)
  })()
  return freed
}

/**
 * Brings the cache within its limits after a read for the node `keep`, which
 * never goes: while its author is over their share, the node of theirs looked at
 * longest ago goes, and then the same over everyone's nodes.
 */
export function makeRoom(
  db: Db,
  { keep, authorMost = AUTHOR_BYTES_MOST, allMost = ALL_BYTES_MOST }: { keep: { author: PublicKeyHex; id: string }; authorMost?: number; allMost?: number },
): Promise<void> {
  return inLine(db, async () => {
    const oldestOfAuthor = statement(db, 'SELECT id FROM nodes WHERE author = ? AND id <> ? AND bytes > 0 ORDER BY looked_at LIMIT 1', { pluck: true })
    for (let held = keptBytes(db, keep.author); held > authorMost; ) {
      const id = oldestOfAuthor.get(keep.author, keep.id) as string | undefined
      if (id === undefined) break
      held -= await dropNode(db, keep.author, id)
    }
    const oldest = statement(db, 'SELECT author, id FROM nodes WHERE bytes > 0 AND (author <> ? OR id <> ?) ORDER BY looked_at LIMIT 1')
    for (let held = keptBytes(db); held > allMost; ) {
      const node = oldest.get(keep.author, keep.id) as { author: PublicKeyHex; id: string } | undefined
      if (node === undefined) break
      held -= await dropNode(db, node.author, node.id)
    }
  })
}

/**
 * Forgets each node not looked at since `before`, and the text of each withdrawn
 * node that a stop left behind, each in its turn on the line. The cache may close
 * between two of them, which ends it.
 */
export async function dropUnasked(db: Db, before: number): Promise<void> {
  type Key = Pick<KeptNode, 'author' | 'id'>
  const left = statement(db, 'SELECT author, id FROM nodes WHERE blocks > 0 AND state IN (SELECT value FROM json_each(?))').all(
    JSON.stringify([...WITHDRAWN]),
  ) as Key[]
  const old = statement(db, 'SELECT author, id FROM nodes WHERE looked_at < ?').all(before) as Key[]
  for (const { author, id } of left) {
    if (!db.open) return
    await dropNodeText(db, author, id)
    await nextUnit()
  }
  for (const { author, id } of old) {
    if (!db.open) return
    await inLine(db, async () => {
      // The node may have been looked at while the others went.
      const node = nodeOf(db, author, id)
      if (node !== null && node.lookedAt < before) await dropNode(db, author, id)
    })
    await nextUnit()
  }
}
