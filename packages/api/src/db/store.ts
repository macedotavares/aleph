// Every statement the instance runs, prepared once when the store is made. A service calls
// these functions and writes no SQL. A document goes in and comes out as its bytes. The
// store keeps no rule of the instance's: which document may replace which is a service's
// to judge, inside `transaction`.

import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite'
import type { BlockSummary, DigestHex, KeyList, LinkAnswer, PublicKeyHex, RuleName } from '@aleph/shared'
import { inTransaction } from './transaction.js'

type NameState = 'current' | 'former' | 'released'

interface AuthorRow {
  author: PublicKeyHex
  blocks: number
  bytes: number
  notBefore: string | null
  release: Uint8Array | null
  registeredAt: string
}

interface NameRow {
  name: string
  author: PublicKeyHex
  state: NameState
  claimedAt: string
  document: Uint8Array
  receivedAt: string
}

/** A block to store: the version at an address, or the request that unpublished it, which has no fingerprint. */
interface NewBlock {
  author: PublicKeyHex
  id: string
  state: 'published' | 'unpublished'
  signedAt: string
  fingerprint: DigestHex | null
  signer: PublicKeyHex
  device: PublicKeyHex
  document: Uint8Array
  receivedAt: string
}

/** A stored block, with the length of its document, which the author's counts add up. */
interface BlockRow extends NewBlock {
  bytes: number
}

/** One published block of a list, without its document. */
interface ListedBlock extends Pick<BlockSummary, 'id' | 'fingerprint' | 'signer' | 'device'> {
  signedAt: string
  /** The node whose takedown covers it, the earliest with more than one; null with none. */
  takenDown: string | null
}

/**
 * A statement's rows, typed as nothing, so that the caller names the row its columns make.
 * Each column is aliased to a member of that row, and a STRICT table holds it to its type.
 */
const rowsOf = (statement: StatementSync, ...values: SQLInputValue[]): unknown => statement.all(...values)

/** What the row of a room's link counts for by itself, which stays after the link closed. */
const LINK_ROW_BYTES = 512

function authorStatements(db: DatabaseSync) {
  const read = db.prepare('SELECT author, blocks, bytes, not_before AS notBefore, release, registered_at AS registeredAt FROM authors WHERE author = ?')
  const add = db.prepare('INSERT INTO authors (author, registered_at) VALUES (?, ?)')
  // Everything stored for one key, table by table, a key without an author's row among them.
  const count = db.prepare(
    `SELECT (SELECT count(*) FROM blocks WHERE author = ?1) AS blocks,
       (SELECT coalesce(sum(bytes), 0) FROM blocks WHERE author = ?1)
       + (SELECT coalesce(sum(length(document)), 0) FROM node_releases WHERE author = ?1)
       + (SELECT coalesce(sum(length(document)), 0) FROM profiles WHERE author = ?1)
       + (SELECT coalesce(sum(length(document)), 0) FROM handles WHERE author = ?1)
       + coalesce((SELECT length(release) FROM authors WHERE author = ?1), 0)
       + (SELECT coalesce(sum(length(statement)), 0) FROM devices WHERE person = ?1)
       + (SELECT coalesce(sum(${LINK_ROW_BYTES} + coalesce(length(open) + length(answer), 0) + coalesce(length(sealed), 0)), 0)
          FROM node_links WHERE person = ?1) AS bytes`,
  )
  const setCounts = db.prepare('UPDATE authors SET blocks = ?, bytes = ? WHERE author = ?')
  const leave = db.prepare('UPDATE authors SET release = ?, not_before = ? WHERE author = ?')
  const bar = db.prepare('UPDATE authors SET not_before = ? WHERE author = ?')
  return {
    authorRow: (author: string) => read.get(author) as AuthorRow | undefined,
    addAuthor(author: string, at: string): void {
      add.run(author, at)
    },
    /**
     * Works out again what is stored for a key: the addresses it uses, and the bytes of its
     * blocks, release records, card, claims, request to leave, device statements and links. Writes both on the
     * author's row, when the key has one, and answers them.
     */
    countHeld(key: string): { blocks: number; bytes: number } {
      const held = count.get(key) as { blocks: number; bytes: number }
      setCounts.run(held.blocks, held.bytes, key)
      return held
    },
    /** Stores the request by which the author left, and lets nothing signed at or before it back in. */
    setAuthorRelease(author: string, document: Uint8Array, releasedAt: string): void {
      leave.run(document, releasedAt, author)
    },
    /** Lets nothing the author signed at or before `at` take a name here again. */
    barBefore(author: string, at: string): void {
      bar.run(at, author)
    },
  }
}

const NAME_COLUMNS = 'name, author, state, claimed_at AS claimedAt, document, received_at AS receivedAt'

function nameStatements(db: DatabaseSync) {
  const read = db.prepare(`SELECT ${NAME_COLUMNS} FROM handles WHERE name = ?`)
  const readAll = db.prepare(`SELECT ${NAME_COLUMNS} FROM handles WHERE author = ? ORDER BY name`)
  const put = db.prepare(
    `INSERT INTO handles (name, author, state, claimed_at, document, received_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (name) DO UPDATE SET author = excluded.author, state = excluded.state, claimed_at = excluded.claimed_at,
       document = excluded.document, received_at = excluded.received_at`,
  )
  const setState = db.prepare('UPDATE handles SET state = ? WHERE name = ?')
  const releaseAll = db.prepare("UPDATE handles SET state = 'released' WHERE author = ?")
  const remove = db.prepare('DELETE FROM handles WHERE name = ?')
  return {
    nameRow: (name: string) => read.get(name) as NameRow | undefined,
    namesOf: (author: string) => rowsOf(readAll, author) as NameRow[],
    /** Stores a name's row, over the one the name had. A second `current` name for one author throws. */
    putName(row: NameRow): void {
      put.run(row.name, row.author, row.state, row.claimedAt, row.document, row.receivedAt)
    },
    setNameState(name: string, state: NameState): void {
      setState.run(state, name)
    },
    setAllNamesReleased(author: string): void {
      releaseAll.run(author)
    },
    deleteName(name: string): void {
      remove.run(name)
    },
  }
}

/** The node of the earliest takedown that covers a row of `blocks`, or null. */
const FIRST_COVER = `(SELECT t.node FROM taken_down c JOIN takedowns t ON t.author = c.author AND t.node = c.node
  WHERE c.author = blocks.author AND c.id = blocks.id ORDER BY t.taken_down_at, t.node LIMIT 1)`

function blockStatements(db: DatabaseSync) {
  const columns = 'author, id, state, signed_at AS signedAt, fingerprint, signer, device, bytes, document, received_at AS receivedAt'
  const read = db.prepare(`SELECT ${columns} FROM blocks WHERE author = ? AND id = ?`)
  const readMany = db.prepare(`SELECT ${columns} FROM blocks WHERE author = ? AND id IN (SELECT value FROM json_each(?))`)
  const put = db.prepare(
    `INSERT INTO blocks (author, id, state, signed_at, fingerprint, signer, device, bytes, document, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (author, id) DO UPDATE SET state = excluded.state, signed_at = excluded.signed_at, fingerprint = excluded.fingerprint,
       signer = excluded.signer, device = excluded.device, bytes = excluded.bytes, document = excluded.document,
       received_at = excluded.received_at`,
  )
  const list = db.prepare(
    `SELECT id, fingerprint, signed_at AS signedAt, signer, device, ${FIRST_COVER} AS takenDown FROM blocks
     WHERE author = ? AND id > ? AND state = 'published' AND (? IS NULL OR device = ?) ORDER BY id LIMIT ?`,
  )
  const remove = db.prepare('DELETE FROM blocks WHERE author = ?')
  return {
    blockAt: (author: string, id: string) => read.get(author, id) as BlockRow | undefined,
    /** The rows the author has among `ids`, in no promised order. */
    blocksIn: (author: string, ids: readonly string[]) => rowsOf(readMany, author, JSON.stringify(ids)) as BlockRow[],
    /** Stores what is at an address now, over what was there. */
    putBlock(row: NewBlock): void {
      const { author, id, state, signedAt, fingerprint, signer, device, document, receivedAt } = row
      put.run(author, id, state, signedAt, fingerprint, signer, device, document.byteLength, document, receivedAt)
    },
    /** A page of at most `limit` published blocks whose ids follow `after`, in the order of the ids, from one device when `device` names it. */
    listPublished(author: string, after: string | undefined, limit: number, device: string | undefined): ListedBlock[] {
      // No id is empty, so every id follows the empty text.
      return rowsOf(list, author, after ?? '', device ?? null, device ?? null, limit) as ListedBlock[]
    },
    /** Deletes every row the author has, and answers how many there were. */
    deleteBlocksOf: (author: string) => Number(remove.run(author).changes),
  }
}

/** The latest release record of a node: what it says, who signed it, and its bytes. */
interface NodeReleaseRow {
  author: PublicKeyHex
  id: string
  number: number
  /** The time of the node's latest release told to the people who follow its author, or null with none. */
  announcedAt: string | null
  signedAt: string
  fingerprint: DigestHex
  signer: PublicKeyHex
  device: PublicKeyHex
  document: Uint8Array
  receivedAt: string
}

function nodeReleaseStatements(db: DatabaseSync) {
  const said = 'id, number, announced_at AS announcedAt, signed_at AS signedAt, fingerprint, signer, device'
  const read = db.prepare(`SELECT author, ${said}, document, received_at AS receivedAt FROM node_releases WHERE author = ? AND id = ?`)
  const put = db.prepare(
    `INSERT INTO node_releases (author, id, number, announced_at, signed_at, fingerprint, signer, device, document, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (author, id) DO UPDATE SET number = excluded.number, announced_at = excluded.announced_at, signed_at = excluded.signed_at,
       fingerprint = excluded.fingerprint, signer = excluded.signer, device = excluded.device, document = excluded.document,
       received_at = excluded.received_at`,
  )
  const list = db.prepare(
    `SELECT ${said} FROM node_releases WHERE author = ? AND id > ?
       AND NOT EXISTS (SELECT 1 FROM taken_down c WHERE c.author = node_releases.author AND c.id = node_releases.id) ORDER BY id LIMIT ?`,
  )
  const remove = db.prepare('DELETE FROM node_releases WHERE author = ? AND id = ?')
  const removeAll = db.prepare('DELETE FROM node_releases WHERE author = ?')
  return {
    nodeReleaseAt: (author: string, id: string) => read.get(author, id) as NodeReleaseRow | undefined,
    /** Stores a node's release record over the one it had. */
    putNodeRelease(row: NodeReleaseRow): void {
      const { author, id, number, announcedAt, signedAt, fingerprint, signer, device, document, receivedAt } = row
      put.run(author, id, number, announcedAt, signedAt, fingerprint, signer, device, document, receivedAt)
    },
    /** A page of at most `limit` of the author's records whose ids follow `after`, in the order of the ids, without their documents. A node taken down is left out. */
    listNodeReleases: (author: string, after: string | undefined, limit: number) =>
      rowsOf(list, author, after ?? '', limit) as Array<Omit<NodeReleaseRow, 'author' | 'document' | 'receivedAt'>>,
    deleteNodeRelease(author: string, id: string): void {
      remove.run(author, id)
    },
    deleteNodeReleasesOf(author: string): void {
      removeAll.run(author)
    },
  }
}

/** A node the operator took down: when, why as its author is told, and the operator's own note. */
interface TakedownRow {
  author: PublicKeyHex
  node: string
  takenDownAt: string
  reason: string
  note: string | null
}

function takedownStatements(db: DatabaseSync) {
  const columns = 't.author, t.node, t.taken_down_at AS takenDownAt, t.reason, t.note'
  const put = db.prepare(
    `INSERT INTO takedowns (author, node, taken_down_at, reason, note) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (author, node) DO UPDATE SET taken_down_at = excluded.taken_down_at, reason = excluded.reason, note = excluded.note`,
  )
  const cover = db.prepare('INSERT INTO taken_down (author, id, node) SELECT ?, value, ? FROM json_each(?) WHERE true ON CONFLICT DO NOTHING')
  const remove = db.prepare('DELETE FROM takedowns WHERE author = ? AND node = ?')
  const covering = db.prepare(
    `SELECT ${columns} FROM taken_down c JOIN takedowns t ON t.author = c.author AND t.node = c.node
     WHERE c.author = ? AND c.id = ? ORDER BY t.taken_down_at, t.node LIMIT 1`,
  )
  const among = db.prepare('SELECT DISTINCT id FROM taken_down WHERE author = ? AND id IN (SELECT value FROM json_each(?))')
  const ofAuthor = db.prepare(`SELECT ${columns} FROM takedowns t WHERE t.author = ? ORDER BY t.node`)
  const all = db.prepare(`SELECT ${columns} FROM takedowns t ORDER BY t.taken_down_at, t.author, t.node`)
  return {
    /** Keeps a takedown, over the one the node had, with the addresses it covers beside any it covered before. */
    putTakedown(row: TakedownRow, ids: readonly string[]): void {
      put.run(row.author, row.node, row.takenDownAt, row.reason, row.note)
      cover.run(row.author, row.node, JSON.stringify(ids))
    },
    /** Deletes a node's takedown with every address it covers. Answers whether there was one. */
    deleteTakedown: (author: string, node: string) => Number(remove.run(author, node).changes) > 0,
    /** The earliest takedown that covers an address. */
    takedownAt: (author: string, id: string) => covering.get(author, id) as TakedownRow | undefined,
    /** Those of `ids` that a takedown covers. */
    takenDownAmong: (author: string, ids: readonly string[]) =>
      new Set((rowsOf(among, author, JSON.stringify(ids)) as Array<{ id: string }>).map((row) => row.id)),
    takedownsOf: (author: string) => rowsOf(ofAuthor, author) as TakedownRow[],
    allTakedowns: () => rowsOf(all) as TakedownRow[],
  }
}

function deviceStatements(db: DatabaseSync) {
  const add = db.prepare('INSERT INTO devices (person, device, statement, first_seen_at) VALUES (?, ?, ?, ?) ON CONFLICT (person, device) DO NOTHING')
  const readAll = db.prepare('SELECT statement AS document FROM devices WHERE person = ? ORDER BY first_seen_at, device')
  const kept = db.prepare('SELECT 1 FROM devices WHERE person = ? AND device = ?')
  const known = db.prepare('SELECT 1 FROM authors WHERE author = ? UNION ALL SELECT 1 FROM devices WHERE person = ? LIMIT 1')
  const addRemoval = db.prepare('INSERT INTO removals (person, device, removal, received_at) VALUES (?, ?, ?, ?) ON CONFLICT (person, device) DO NOTHING')
  const readRemovals = db.prepare('SELECT removal AS document FROM removals WHERE person = ? ORDER BY received_at, device')
  const readRemoval = db.prepare('SELECT removal AS document FROM removals WHERE person = ? AND device = ?')
  const documents = (rows: unknown) => (rows as Array<{ document: Uint8Array }>).map((row) => row.document)
  return {
    /** Keeps the first statement seen for a person's device. Answers whether this one was stored. */
    putDevice: (person: string, device: string, statement: Uint8Array, at: string) => Number(add.run(person, device, statement, at).changes) > 0,
    devicesOf: (person: string) => documents(rowsOf(readAll, person)),
    /** Whether a statement is kept for this device of the person. */
    deviceKept: (person: string, device: string) => kept.get(person, device) !== undefined,
    /** Whether the person is an author here, or one of their devices has signed something kept here. */
    personKnown: (person: string) => known.get(person, person) !== undefined,
    /** Keeps the first removal of a device, which is permanent. Answers whether this one was stored. */
    putRemoval: (person: string, device: string, removal: Uint8Array, at: string) => Number(addRemoval.run(person, device, removal, at).changes) > 0,
    removalsOf: (person: string) => documents(rowsOf(readRemovals, person)),
    removalAt: (person: string, device: string) => documents(rowsOf(readRemoval, person, device))[0],
  }
}

/** The author's card as it is kept: the latest one, which the service chooses. */
interface ProfileRow {
  author: PublicKeyHex
  issuedAt: string
  fingerprint: DigestHex
  signer: PublicKeyHex
  device: PublicKeyHex
  document: Uint8Array
  receivedAt: string
}

function profileStatements(db: DatabaseSync) {
  const read = db.prepare(
    'SELECT author, issued_at AS issuedAt, fingerprint, signer, device, document, received_at AS receivedAt FROM profiles WHERE author = ?',
  )
  const put = db.prepare(
    `INSERT INTO profiles (author, issued_at, fingerprint, signer, device, document, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (author) DO UPDATE SET issued_at = excluded.issued_at, fingerprint = excluded.fingerprint, signer = excluded.signer,
       device = excluded.device, document = excluded.document, received_at = excluded.received_at`,
  )
  const remove = db.prepare('DELETE FROM profiles WHERE author = ?')
  return {
    profileOf: (author: string) => read.get(author) as ProfileRow | undefined,
    /** Stores an author's card over the one they had. */
    putProfile(row: ProfileRow): void {
      put.run(row.author, row.issuedAt, row.fingerprint, row.signer, row.device, row.document, row.receivedAt)
    },
    deleteProfile(author: string): void {
      remove.run(author)
    },
  }
}

/** An invitation in an inbox, with what the instance reads of it: who sent it, for which room, when, and the handle and domain the sender stated. */
interface InvitationRow {
  person: PublicKeyHex
  sender: PublicKeyHex
  room: PublicKeyHex
  sentAt: string
  fingerprint: DigestHex
  handle: string
  domain: string
  document: Uint8Array
  receivedAt: string
}

function inboxStatements(db: DatabaseSync) {
  const read = db.prepare('SELECT sent_at AS sentAt, fingerprint, document IS NOT NULL AS live FROM inbox WHERE person = ? AND sender = ? AND room = ?')
  const put = db.prepare(
    `INSERT INTO inbox (person, sender, room, sent_at, fingerprint, handle, domain, document, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (person, sender, room) DO UPDATE SET sent_at = excluded.sent_at, fingerprint = excluded.fingerprint, handle = excluded.handle,
       domain = excluded.domain, document = excluded.document, received_at = excluded.received_at`,
  )
  // A row with no document is what is left of an invitation its person deleted. It is served to nobody and takes no place in
  // the inbox, and it keeps its place in its sender's count, so that a decline looks to the sender like silence.
  const readAll = db.prepare('SELECT document FROM inbox WHERE person = ? AND document IS NOT NULL ORDER BY received_at, rowid')
  const countIn = db.prepare('SELECT count(*) AS held FROM inbox WHERE person = ? AND document IS NOT NULL')
  const countFrom = db.prepare('SELECT count(*) AS held FROM inbox WHERE sender = ?')
  const drop = db.prepare('UPDATE inbox SET document = NULL WHERE person = ? AND sender = ? AND room = ? AND sent_at = ? AND document IS NOT NULL')
  const remove = db.prepare('DELETE FROM inbox WHERE person = ? AND sender = ? AND room = ? AND sent_at = ?')
  const removeOf = db.prepare('DELETE FROM inbox WHERE person = ?')
  const removeFrom = db.prepare('DELETE FROM inbox WHERE sender = ?')
  const note = db.prepare('INSERT INTO requests_seen (fingerprint, until) VALUES (?, ?) ON CONFLICT (fingerprint) DO NOTHING')
  const forget = db.prepare('DELETE FROM requests_seen WHERE until < ?')
  const readMark = db.prepare('SELECT mark FROM inbox_marks WHERE person = ?')
  const addWait = db.prepare('INSERT INTO inbox_waits (fingerprint, person, until) VALUES (?, ?, ?)')
  const countWaits = db.prepare('SELECT count(*) AS held FROM inbox_waits WHERE person = ? AND until > ?')
  const endWait = db.prepare('DELETE FROM inbox_waits WHERE fingerprint = ?')
  const forgetWaits = db.prepare('DELETE FROM inbox_waits WHERE until <= ?')
  const held = (statement: StatementSync, key: string) => (statement.get(key) as { held: number }).held
  return {
    /**
     * When the invitation an inbox holds from a sender for a room was signed, and its fingerprint. `live` is 0 for one its
     * person deleted, of which the inbox keeps these two alone.
     */
    invitationAt: (person: string, sender: string, room: string) =>
      read.get(person, sender, room) as (Pick<InvitationRow, 'sentAt' | 'fingerprint'> & { live: 0 | 1 }) | undefined,
    /** Stores an invitation over the one its inbox held from that sender for that room. */
    putInvitation(row: InvitationRow): void {
      put.run(row.person, row.sender, row.room, row.sentAt, row.fingerprint, row.handle, row.domain, row.document, row.receivedAt)
    },
    /** A person's invitations as their bytes, in the order they arrived. */
    inboxOf: (person: string) => (rowsOf(readAll, person) as Array<{ document: Uint8Array }>).map((row) => row.document),
    invitationsIn: (person: string) => held(countIn, person),
    /** How many invitations one sender's key holds, across every inbox. */
    invitationsFrom: (sender: string) => held(countFrom, sender),
    /**
     * Drops the document of the invitation from a sender for a room that was signed at `sentAt`, and keeps when it was signed
     * and its fingerprint. Answers whether the inbox held the invitation with its document.
     */
    dropInvitation: (person: string, sender: string, room: string, sentAt: string) => Number(drop.run(person, sender, room, sentAt).changes) > 0,
    /** Deletes everything of the invitation from a sender for a room that was signed at `sentAt`, whether or not its person deleted it before. Answers whether anything was held. */
    deleteInvitation: (person: string, sender: string, room: string, sentAt: string) => Number(remove.run(person, sender, room, sentAt).changes) > 0,
    deleteInboxOf(person: string): void {
      removeOf.run(person)
    },
    /** Deletes every invitation a sender left, in whichever inbox, with what is kept of the ones deleted, and answers how many rows went. */
    deleteInvitationsFrom: (sender: string) => Number(removeFrom.run(sender).changes),
    /** Notes a request the instance answers, until the time after which it is refused for its age. Answers false for one it had noted. */
    noteRequest: (fingerprint: string, until: string) => Number(note.run(fingerprint, until).changes) > 0,
    /** Drops the notes of requests whose time passed before `at`. */
    forgetRequests(at: string): void {
      forget.run(at)
    },
    /** The mark of a person's inbox, which the database raises with each change to it (`inbox_marks`); 0 for one that never changed. */
    inboxMark: (person: string) => (readMark.get(person) as { mark: number } | undefined)?.mark ?? 0,
    /** Notes a wait the instance holds for a person, by its request's fingerprint, until the time it ends at. */
    openWait(fingerprint: string, person: string, until: string): void {
      addWait.run(fingerprint, person, until)
    },
    /** How many waits a person holds that end after `at`. */
    waitsOf: (person: string, at: string) => (countWaits.get(person, at) as { held: number }).held,
    /** Deletes the note of a wait that ended. */
    endWait(fingerprint: string): void {
      endWait.run(fingerprint)
    },
    /** Deletes the notes of the waits that ended by `at`. */
    forgetWaits(at: string): void {
      forgetWaits.run(at)
    },
  }
}

/** What a room's link opens, as the instance last took it. */
interface NodeLinkRow {
  room: PublicKeyHex
  person: PublicKeyHex
  node: string
  turn: number
  seq: number
  /** The audience the answer is for, by its SHA-256. */
  audience: DigestHex
  opens: LinkAnswer['opens']
  sig: string
  /** The open and the answer as their bytes, and a release's sealed bytes with their SHA-256: null where the link opens nothing. */
  open: Uint8Array | null
  answer: Uint8Array | null
  digest: DigestHex | null
  sealed: Uint8Array | null
  receivedAt: string
}

function linkStatements(db: DatabaseSync) {
  const standing = 'room, person, node, turn, seq, audience, opens, sig, digest, answer IS NOT NULL AS live'
  const read = db.prepare(`SELECT ${standing} FROM node_links WHERE room = ?`)
  const at = db.prepare('SELECT open, answer FROM node_links WHERE person = ? AND node = ? AND answer IS NOT NULL')
  const sealedAt = db.prepare('SELECT sealed FROM node_links WHERE person = ? AND node = ? AND sealed IS NOT NULL')
  const anyOf = db.prepare('SELECT 1 FROM node_links WHERE person = ? AND answer IS NOT NULL LIMIT 1')
  const sealedOf = db.prepare('SELECT sealed FROM node_links WHERE room = ?')
  const empty = 'UPDATE node_links SET open = NULL, answer = NULL, digest = NULL, sealed = NULL WHERE person = ?'
  const emptyNode = db.prepare(`${empty} AND node = ? AND room <> ?`)
  const emptyAll = db.prepare(empty)
  const put = db.prepare(
    `INSERT INTO node_links (room, person, node, turn, seq, audience, opens, sig, open, answer, digest, sealed, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (room) DO UPDATE SET turn = excluded.turn, seq = excluded.seq, audience = excluded.audience, opens = excluded.opens,
       sig = excluded.sig, open = excluded.open, answer = excluded.answer, digest = excluded.digest, sealed = excluded.sealed,
       received_at = excluded.received_at`,
  )
  return {
    /** Where a room's link stands, without its documents. `live` is 1 while it opens something here. */
    linkOfRoom: (room: string) => read.get(room) as (Omit<NodeLinkRow, 'open' | 'answer' | 'sealed' | 'receivedAt'> & { live: 0 | 1 }) | undefined,
    /** The open and the answer of the link that opens a person's node, which one room at most has. */
    linkAt: (person: string, node: string) => at.get(person, node) as { open: Uint8Array; answer: Uint8Array } | undefined,
    /** The sealed bytes of the release that link opens. */
    linkReleaseAt: (person: string, node: string) => (sealedAt.get(person, node) as { sealed: Uint8Array } | undefined)?.sealed,
    /** The sealed bytes a room's link holds. */
    linkReleaseOf: (room: string) => (sealedOf.get(room) as { sealed: Uint8Array | null } | undefined)?.sealed ?? null,
    /** Stores what a room's link opens over what it opened, in place of any other room's at the node's address. */
    putLink(row: NodeLinkRow): void {
      const { room, person, node, turn, seq, audience, opens, sig, open, answer, digest, sealed, receivedAt } = row
      if (answer !== null) emptyNode.run(person, node, room)
      put.run(room, person, node, turn, seq, audience, opens, sig, open, answer, digest, sealed, receivedAt)
    },
    /** Whether a link of a person's opens something here. */
    hasLink: (person: string): boolean => anyOf.get(person) !== undefined,
    /** Drops what every link of a person opens, and keeps where each room stands. */
    emptyLinksOf(person: string): void {
      emptyAll.run(person)
    },
  }
}

/** What the instance holds of its operator (`services/operator.ts`): who they are, the code that waits to be used, their rules and their lists of keys. */
function operatorStatements(db: DatabaseSync) {
  const readOperator = db.prepare('SELECT person FROM operator')
  const putOperator = db.prepare(
    'INSERT INTO operator (one, person, claimed_at) VALUES (1, ?, ?) ON CONFLICT (one) DO UPDATE SET person = excluded.person, claimed_at = excluded.claimed_at',
  )
  const readCode = db.prepare('SELECT digest FROM operator_code')
  const putCode = db.prepare(
    'INSERT INTO operator_code (one, digest, made_at) VALUES (1, ?, ?) ON CONFLICT (one) DO UPDATE SET digest = excluded.digest, made_at = excluded.made_at',
  )
  const dropCode = db.prepare('DELETE FROM operator_code')
  const readRule = db.prepare('SELECT value FROM rules WHERE name = ?')
  const putRule = db.prepare('INSERT INTO rules (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value')
  const onList = db.prepare('SELECT 1 FROM listed_keys WHERE list = ? AND key = ?')
  const readList = db.prepare('SELECT key, added_at AS addedAt FROM listed_keys WHERE list = ? ORDER BY added_at, key')
  const add = db.prepare('INSERT INTO listed_keys (list, key, added_at) VALUES (?, ?, ?) ON CONFLICT (list, key) DO NOTHING')
  const remove = db.prepare('DELETE FROM listed_keys WHERE list = ? AND key = ?')
  return {
    /** The operator's key, or undefined while nobody claimed the instance. */
    operator: () => (readOperator.get() as { person: PublicKeyHex } | undefined)?.person,
    setOperator(person: PublicKeyHex, at: string): void {
      putOperator.run(person, at)
    },
    /** The SHA-256 of the code that waits to be used, if one does. */
    operatorCode: () => (readCode.get() as { digest: DigestHex } | undefined)?.digest,
    setOperatorCode(digest: DigestHex, at: string): void {
      putCode.run(digest, at)
    },
    dropOperatorCode(): void {
      dropCode.run()
    },
    /** What the operator set a rule to, as text, or undefined while they set nothing. */
    ruleText: (rule: RuleName) => (readRule.get(rule) as { value: string } | undefined)?.value,
    setRule(rule: RuleName, value: string): void {
      putRule.run(rule, value)
    },
    keyListed: (list: KeyList, key: PublicKeyHex) => onList.get(list, key) !== undefined,
    keysListed: (list: KeyList) => rowsOf(readList, list) as Array<{ key: PublicKeyHex; addedAt: string }>,
    /** Puts a key on a list. One that is there keeps the time it was added. */
    listKey(list: KeyList, key: PublicKeyHex, at: string): void {
      add.run(list, key, at)
    },
    unlistKey(list: KeyList, key: PublicKeyHex): void {
      remove.run(list, key)
    },
  }
}

/** The store over an open database (`open.ts`). */
export function makeStore(db: DatabaseSync) {
  return {
    ...authorStatements(db),
    ...nameStatements(db),
    ...blockStatements(db),
    ...nodeReleaseStatements(db),
    ...takedownStatements(db),
    ...deviceStatements(db),
    ...profileStatements(db),
    ...inboxStatements(db),
    ...linkStatements(db),
    ...operatorStatements(db),
    /** Runs `run` as one write: kept when its answer's `ok` is true, undone when it is false or `run` throws. */
    transaction<T>(run: () => { ok: boolean } & T): T {
      return inTransaction(db, run, (result) => result.ok)
    },
    close(): void {
      db.close()
    },
  }
}

export type Store = ReturnType<typeof makeStore>
