// `relay.db` (docs/plans/shared-node.md, D37 and D38): every statement the relay runs, prepared
// once when the store opens, and the lock that keeps a second process off the folder. A rule
// calls these functions and writes no SQL; which write is allowed is `rooms.ts`'s to judge,
// inside `transaction`. A row's counts and bytes move in the statement that writes it, so
// what a room holds is never out of step with its tables.

import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import type { PublicKeyHex } from '@aleph/shared'
import { copyDatabase } from './backup.js'
import { workspaceHolding } from './data-folder.js'
import { migrateRelay } from './db/migrations/index.js'

/** SQLite's answer when another connection holds the file's lock. */
const SQLITE_BUSY = 5

export interface RoomRow {
  room: PublicKeyHex
  owner: PublicKeyHex
  node: string
  /** The last number given to a control document, a record and a knock. */
  controls: number
  records: number
  knocks: number
  /** What the room holds: its control documents, records and checkpoint. */
  bytes: number
}

/** Where a write landed: the number it took, and the mark drawn for it. */
export interface Stored {
  n: number
  mark: string
}

interface StoredControl extends Stored {
  /** The room's last record when the document was stored. */
  records: number
  document: Uint8Array
}

/** A record as a member put it: who signed it, under which epoch, its envelope's bytes and the sealed bytes. */
interface NewRecord {
  author: PublicKeyHex
  device: PublicKeyHex
  epoch: number
  envelope: Uint8Array
  sealed: Uint8Array
}

export interface StoredRecord extends NewRecord, Stored {}

interface StoredCheckpoint extends StoredRecord {
  covers: number
  /** The mark of the last record it covers; null where it covers none, or that record went before marks were kept. */
  covers_mark: string | null
}

interface StoredKnock {
  n: number
  person: PublicKeyHex
  request: Uint8Array
}

/** What a wrap adds beside its control document: the epoch, the key it is for and its kind, for the question who lacks one. */
interface WrapNote {
  epoch: number
  recipient: PublicKeyHex
  kind: 'person' | 'device'
}

/** A mark for what is being stored: 16 random bytes, so a store put back to an older copy never draws the one it lost. */
const newMark = (): string => randomBytes(16).toString('hex')

/**
 * A statement's rows, typed as nothing, so that the caller names the row its columns make.
 * Each column is aliased to a member of that row, and a STRICT table holds it to its type.
 */
const rowsOf = (statement: StatementSync, ...values: SQLInputValue[]): unknown => statement.all(...values)

/**
 * Opens `file`, holding it alone, and brings it up to date. The lock is SQLite's own,
 * exclusive for as long as the connection is open, so it dies with the process and leaves
 * nothing behind to clear; a second relay on the folder is refused at once.
 */
function openLocked(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout = 0')
    db.exec('PRAGMA locking_mode = EXCLUSIVE')
    db.exec('PRAGMA journal_mode = WAL')
    db.exec('PRAGMA synchronous = FULL')
    db.exec('PRAGMA foreign_keys = ON')
    // The first write takes the lock, which the connection keeps until it closes.
    db.exec('BEGIN IMMEDIATE')
    db.exec('COMMIT')
  } catch (error) {
    db.close()
    if ((error as { errcode?: unknown }).errcode === SQLITE_BUSY)
      throw new Error(`Another relay is running on ${file}. One folder serves one relay.`, { cause: error })
    throw error
  }
  migrateRelay(db)
  return db
}

function roomStatements(db: DatabaseSync) {
  const read = db.prepare('SELECT room, owner, node, controls, records, knocks, bytes FROM rooms WHERE room = ?')
  const ownedBy = db.prepare('SELECT count(*) AS rooms FROM rooms WHERE owner = ?')
  const owned = db.prepare('SELECT room, owner, node, controls, records, knocks, bytes FROM rooms WHERE owner = ? ORDER BY room')
  const add = db.prepare('INSERT INTO rooms (room, owner, node, opened_at) VALUES (?, ?, ?, ?)')
  const wrappedFor = db.prepare("SELECT DISTINCT room FROM wraps WHERE recipient = ? AND kind = 'person' ORDER BY room")
  return {
    room: (room: string) => read.get(room) as RoomRow | undefined,
    /** The rooms that hold a wrap for the key of `person`: every room they were ever named in. */
    roomsWrappedFor: (person: string) => (rowsOf(wrappedFor, person) as Array<{ room: string }>).map((row) => row.room),
    roomsOwnedBy: (owner: string) => rowsOf(owned, owner) as RoomRow[],
    roomsOf: (owner: string) => Number(ownedBy.get(owner)?.['rooms']),
    addRoom(room: string, owner: string, node: string, at: string): void {
      add.run(room, owner, node, at)
    },
  }
}

function controlStatements(db: DatabaseSync) {
  const after = db.prepare('SELECT n, mark, records, document FROM control WHERE room = ? AND n > ? ORDER BY n')
  const add = db.prepare(
    'INSERT INTO control (room, n, records, document, received_at, mark) SELECT room, controls + 1, records, ?2, ?3, ?4 FROM rooms WHERE room = ?1',
  )
  const same = db.prepare('SELECT n, mark, records FROM control WHERE room = ? AND document = ?')
  const count = db.prepare('UPDATE rooms SET controls = controls + 1, bytes = bytes + ?2 WHERE room = ?1 RETURNING controls')
  const addWrap = db.prepare('INSERT INTO wraps (room, epoch, recipient, kind, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT (room, epoch, recipient) DO NOTHING')
  const marked = db.prepare('SELECT mark FROM control WHERE room = ? AND n = ?')
  const wrapped = db.prepare('SELECT 1 FROM wraps WHERE room = ? AND epoch = ? AND recipient = ?')
  return {
    controls: (room: string, from: number) => rowsOf(after, room, from) as StoredControl[],
    /** Where the room's log holds this very document, byte for byte; undefined where it doesn't. */
    controlHeld: (room: string, document: Uint8Array) => same.get(room, document) as (Stored & { records: number }) | undefined,
    /** The mark of the room's control document `n`; undefined where the log holds no such number. */
    controlMark: (room: string, n: number) => marked.get(room, n)?.['mark'] as string | undefined,
    /** Stores a control document as the room's next, with its wrap's note, and answers where it stands. */
    putControl(room: string, document: Uint8Array, at: string, wrap?: WrapNote): Stored {
      const mark = newMark()
      add.run(room, document, at, mark)
      const n = Number(count.get(room, document.length)?.['controls'])
      if (wrap !== undefined) addWrap.run(room, wrap.epoch, wrap.recipient, wrap.kind, n)
      return { n, mark }
    },
    hasWrap: (room: string, epoch: number, recipient: string) => wrapped.get(room, epoch, recipient) !== undefined,
  }
}

function recordStatements(db: DatabaseSync) {
  const columns = 'n, mark, author, device, epoch, envelope, sealed'
  const after = db.prepare(`SELECT ${columns} FROM records WHERE room = ? AND n > ? ORDER BY n`)
  const next = db.prepare('UPDATE rooms SET records = records + 1, bytes = bytes + ?2 WHERE room = ?1 RETURNING records')
  const add = db.prepare(`INSERT INTO records (room, ${columns}, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const marked = db.prepare('SELECT mark FROM records WHERE room = ? AND n = ?')
  const readCheckpoint = db.prepare(`SELECT ${columns}, covers, covers_mark FROM checkpoints WHERE room = ?`)
  const covered = db.prepare('SELECT coalesce(sum(length(envelope) + length(sealed)), 0) AS bytes FROM records WHERE room = ? AND n <= ?')
  const drop = db.prepare('DELETE FROM records WHERE room = ? AND n <= ?')
  const replace = db.prepare(
    `INSERT INTO checkpoints (room, ${columns}, covers, covers_mark, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (room) DO UPDATE SET n = excluded.n, mark = excluded.mark, author = excluded.author, device = excluded.device, epoch = excluded.epoch,
       envelope = excluded.envelope, sealed = excluded.sealed, covers = excluded.covers,
       covers_mark = excluded.covers_mark, received_at = excluded.received_at`,
  )
  const lessBytes = db.prepare('UPDATE rooms SET bytes = bytes - ? WHERE room = ?')
  const sizeOf = (record: NewRecord): number => record.envelope.length + record.sealed.length
  const checkpoint = (room: string) => readCheckpoint.get(room) as StoredCheckpoint | undefined
  /** The bytes a checkpoint that covers up to `covers` would take off the room: the records it drops and the checkpoint it replaces. */
  const bytesFreedBy = (room: string, covers: number): number => {
    const old = checkpoint(room)
    return Number(covered.get(room, covers)?.['bytes']) + (old === undefined ? 0 : sizeOf(old))
  }
  /** The mark of record `n` where the room still knows it: a record it holds, its checkpoint, or the last record that checkpoint covers. */
  const recordMark = (room: string, n: number): string | null => {
    const held = checkpoint(room)
    if (held?.n === n) return held.mark
    if (held?.covers === n) return held.covers_mark
    return (marked.get(room, n)?.['mark'] as string | undefined) ?? null
  }
  return {
    recordMark,
    records: (room: string, from: number) => rowsOf(after, room, from) as StoredRecord[],
    checkpoint,
    bytesFreedBy,
    /** Stores a record as the room's next, and answers where it stands. */
    putRecord(room: string, record: NewRecord, at: string): Stored {
      const mark = newMark()
      const n = Number(next.get(room, sizeOf(record))?.['records'])
      add.run(room, n, mark, record.author, record.device, record.epoch, record.envelope, record.sealed, at)
      return { n, mark }
    },
    /** Stores a checkpoint as the room's next record, in place of the one before, drops the records it covers, and answers where it stands (D28). */
    putCheckpoint(room: string, record: NewRecord, covers: number, at: string): Stored {
      const mark = newMark()
      const coversMark = recordMark(room, covers)
      const freed = bytesFreedBy(room, covers)
      const n = Number(next.get(room, sizeOf(record))?.['records'])
      drop.run(room, covers)
      replace.run(room, n, mark, record.author, record.device, record.epoch, record.envelope, record.sealed, covers, coversMark, at)
      lessBytes.run(freed, room)
      return { n, mark }
    },
  }
}

function knockStatements(db: DatabaseSync) {
  const waiting = db.prepare('SELECT n, person, request FROM knocks WHERE room = ? ORDER BY n')
  const count = db.prepare('UPDATE rooms SET knocks = knocks + 1 WHERE room = ? RETURNING knocks')
  const add = db.prepare('INSERT INTO knocks (room, n, person, request, received_at) VALUES (?, ?, ?, ?, ?)')
  const expire = db.prepare('DELETE FROM knocks WHERE room = ? AND received_at < ?')
  const drop = db.prepare('DELETE FROM knocks WHERE room = ? AND person = ?')
  return {
    knocks: (room: string) => rowsOf(waiting, room) as StoredKnock[],
    /** Stores a knock as the room's next, and answers its number. */
    putKnock(room: string, person: string, request: Uint8Array, at: string): number {
      const n = Number(count.get(room)?.['knocks'])
      add.run(room, n, person, request, at)
      return n
    },
    /** Drops the room's knocks received before `before`, which have waited past an invitation's life (D33). */
    expireKnocks(room: string, before: string): void {
      expire.run(room, before)
    },
    /** Drops a person's waiting knock: a grant has answered it, or their newer knock replaces it. */
    dropKnock(room: string, person: string): void {
      drop.run(room, person)
    },
  }
}

/** An owner's answer to a person's request, as stored: the invitation the request named, and the answer's bytes as checked. */
interface StoredAnswer {
  invite: string
  answer: Uint8Array
  received_at: string
}

function answerStatements(db: DatabaseSync) {
  const read = db.prepare('SELECT invite, answer, received_at FROM answers WHERE room = ? AND person = ?')
  const put = db.prepare('INSERT OR REPLACE INTO answers (room, person, invite, answer, received_at) VALUES (?, ?, ?, ?, ?)')
  const expire = db.prepare('DELETE FROM answers WHERE room = ? AND received_at < ?')
  const drop = db.prepare('DELETE FROM answers WHERE room = ? AND person = ?')
  return {
    /** The owner's answer to `person`'s request in `room`, when one is kept. */
    answerFor: (room: string, person: string) => read.get(room, person) as StoredAnswer | undefined,
    /** Keeps the owner's answer to `person`'s request, in place of any answer before it. */
    putAnswer(room: string, person: string, invite: string, answer: Uint8Array, at: string): void {
      put.run(room, person, invite, answer, at)
    },
    /** Drops the room's answers kept since before `before`, past an invitation's life (D33). */
    expireAnswers(room: string, before: string): void {
      expire.run(room, before)
    },
    /** Drops `person`'s answer: their newer request names another invitation. */
    dropAnswer(room: string, person: string): void {
      drop.run(room, person)
    },
  }
}

function ownerWrapStatements(db: DatabaseSync) {
  const all = db.prepare('SELECT document FROM owner_wraps WHERE room = ? ORDER BY received_at, recipient')
  const sizeOf = db.prepare('SELECT length(document) AS bytes FROM owner_wraps WHERE room = ? AND recipient = ?')
  const put = db.prepare('INSERT OR REPLACE INTO owner_wraps (room, recipient, kind, document, received_at) VALUES (?, ?, ?, ?, ?)')
  const count = db.prepare('UPDATE rooms SET bytes = bytes + ?2 WHERE room = ?1')
  return {
    /** The room's owner wraps, as stored, the oldest first. */
    ownerWraps: (room: string) => (rowsOf(all, room) as Array<{ document: Uint8Array }>).map((row) => row.document),
    /** The bytes of the owner wrap the room holds for `recipient`, 0 for none. */
    ownerWrapBytes: (room: string, recipient: string) => Number(sizeOf.get(room, recipient)?.['bytes'] ?? 0),
    /** Keeps an owner wrap for `recipient`, in place of the one before it, and counts the difference in the room's bytes. */
    putOwnerWrap(room: string, recipient: string, kind: 'person' | 'device', document: Uint8Array, at: string): void {
      const before = Number(sizeOf.get(room, recipient)?.['bytes'] ?? 0)
      put.run(room, recipient, kind, document, at)
      count.run(room, document.length - before)
    },
  }
}

/** The copy a page reads, as stored: its envelope's bytes and its sealed bytes. */
type StoredReading = Pick<NewRecord, 'envelope' | 'sealed'>

function readingStatements(db: DatabaseSync) {
  const read = db.prepare('SELECT envelope, sealed FROM readings WHERE room = ?')
  const size = db.prepare('SELECT length(envelope) + length(sealed) AS bytes FROM readings WHERE room = ?')
  const put = db.prepare('INSERT OR REPLACE INTO readings (room, envelope, sealed, received_at) VALUES (?, ?, ?, ?)')
  const drop = db.prepare('DELETE FROM readings WHERE room = ?')
  const count = db.prepare('UPDATE rooms SET bytes = bytes + ?2 WHERE room = ?1')
  /** The bytes of the copy the room holds, 0 for none. */
  const readingBytes = (room: string): number => Number(size.get(room)?.['bytes'] ?? 0)
  return {
    readingBytes,
    reading: (room: string) => read.get(room) as StoredReading | undefined,
    /** Keeps the room's copy in place of the one before it. */
    putReading(room: string, { envelope, sealed }: StoredReading, at: string): void {
      const before = readingBytes(room)
      put.run(room, envelope, sealed, at)
      count.run(room, envelope.length + sealed.length - before)
    },
    /** Drops the room's copy, where it holds one. */
    dropReading(room: string): void {
      const before = readingBytes(room)
      if (before === 0) return
      drop.run(room)
      count.run(room, -before)
    },
  }
}

/** Opens the relay's store at `file`, or `:memory:` for a test, refusing a folder inside a workspace and a file another relay holds. */
export function openRelayStore(file: string) {
  if (file !== ':memory:') {
    const folder = path.dirname(path.resolve(file))
    const workspace = workspaceHolding(folder)
    if (workspace !== undefined) throw new Error(`relay.db can't be in ${folder}, because ${workspace} holds a home.org and is therefore a workspace.`)
    mkdirSync(folder, { recursive: true })
  }
  const db = openLocked(file)
  return {
    ...roomStatements(db),
    ...controlStatements(db),
    ...recordStatements(db),
    ...knockStatements(db),
    ...answerStatements(db),
    ...ownerWrapStatements(db),
    ...readingStatements(db),
    /** Runs `run` as one write, whole or not at all: committed when it returns, rolled back when it throws. */
    transaction<T>(run: () => T): T {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = run()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    /** The names of the tables, for the test that presence is kept in none. */
    tables: () => (rowsOf(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")) as Array<{ name: string }>).map((row) => row.name),
    /** Copies the database to `to` while the relay goes on reading and writing (`backup.ts`). */
    copyTo: (to: string) => copyDatabase(db, to),
    close(): void {
      db.close()
    },
  }
}

export type RelayStore = ReturnType<typeof openRelayStore>
