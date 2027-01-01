// A shared node's room as a take brings it (`shared_rooms`, docs/plans/shared-node.md, D9, D11): what the applier
// does first, before it reads which records the take left out.
//
// The workspace's document keeps no record of a shared block (D5), so the log of the computer that shared a node
// carries the share as records deleted, with the room's row. A computer that wrote those deletes into its index
// dropped the node's rows as rows gone for good. Here the room's row is written first, and a node this index holds
// as the person's own is given its home under the Shared node in the same transaction (`adoptSharedNode`): its
// rows then read as their shared node's document's to keep, and the take leaves them and the lists under them as
// they stand. The sharing service follows the room once the take has landed (`session/devices.ts`, `roomsTaken`).
//
// A take un-shares a node the same way round (docs/plans/shared-node.md, SN4 step 3): the computer that stopped
// sharing the person's own node deleted the room's row and wrote the node's records back into the workspace's
// document. Here the node's home leaves the Shared node first (`moveHomeFromShared`), so its rows read as the
// workspace's own before the take's records are read, and the take writes them as any row's. Left shared here, this
// computer's translator took the records out of the document again, and every computer lost the rows. The sharing
// service lets the node's document go once the take has landed (`../sharing/unshared.ts`).
//
// Someone else's node whose room a take deletes ended on another computer of the person's, which made their copy
// of it (docs/plans/kept-copy.md, decision 11): the copy's rows come in the same take as new records, under ids of
// their own. Here the node is marked `ended`, and its rows and its room's row stay in this index as they stand: the
// take leaves the room's row alone (`Adopted.ended`), since a computer that holds no document of the node asks its
// relay with it. The sharing service then points what only this computer holds at the copy and takes the node's
// rows out (`../sharing/endings.ts`, `finishEnded`).

import type { Database } from 'better-sqlite3'
import { present, type DocumentEntry } from '@aleph/shared'
import { setSharedRoom, sharedRoomOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { asSharing } from '../services/shared-guard.js'
import { adoptSharedNode, moveHomeFromShared, type AdoptedRow } from '../services/shared-home.js'
import { markEnded } from '../sharing/manifest.js'
import type { DocumentSide } from './document-side.js'
import { SETTINGS, type DocumentReader } from './reader.js'

const ROOMS = present(SETTINGS.find((t) => t.table === 'shared_rooms'))
const TRASH = present(SETTINGS.find((t) => t.table === 'trash'))

/** What the adoption of a take's rooms did. */
export interface Adopted {
  /** The rooms' rows written, and the Trash's entries written ahead of the take's own write of the Trash. */
  settings: number
  /** The rows taken out of an adopted node: the workspace's own, for the take's filing. */
  unplaced: string[]
  /** Someone else's nodes whose room the document dropped, marked `ended`: the take leaves their room's row in the index. */
  ended: string[]
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/**
 * A node whose room the document no longer holds, and this index holds as shared: the person's own made the
 * workspace's own again, its home leaving the Shared node and its room's row going, in the take's transaction, and
 * someone else's marked `ended` with its rows and its room's row left as they stand. Which it was, false for neither.
 */
function unshare(db: Database, side: DocumentSide, node: string): 'own' | 'theirs' | false {
  if (side.settings(ROOMS, node).length > 0) return false
  const room = sharedRoomOf(db, node)
  if (room === null) return false
  if (room.theirs) {
    markEnded(db, node)
    return 'theirs'
  }
  return asSharing(db, () => moveHomeFromShared({ db, requestOrgSync: () => undefined }, node)) !== false && 'own'
}

/**
 * The room the document holds for `node` written into the index where it reads differently, whose the node is
 * included; whether it was. The document leaves a null column out of its row, so an owner it lacks reads as unknown.
 */
function writeRoom(db: Database, side: DocumentSide, node: string): boolean {
  const value = side.settings(ROOMS, node)[0]?.value
  const [room, relay, openedAt, owner] = [text(value?.['room']), text(value?.['relay']), text(value?.['opened_at']), text(value?.['owner'])]
  // A row the document holds half of leaves the index's as it is.
  if (room === null || relay === null || openedAt === null) return false
  const theirs = value?.['theirs'] === 1
  const stay = typeof value?.['stay'] === 'number' ? value['stay'] : 0
  const had = sharedRoomOf(db, node)
  const same = had !== null && had.room === room && had.relay === relay && had.openedAt === openedAt
  if (same && had.owner === owner && had.theirs === theirs && had.stay === stay) return false
  setSharedRoom(db, node, { room, relay, openedAt, owner, theirs, stay })
  return true
}

/**
 * The rooms a take named (`rooms`, by their nodes), written, and each node this index holds as the person's own
 * given its home under the Shared node. A row under it that the document still keeps a record of is the workspace's
 * own: its place there goes, unless the Trash holds it, and its filing follows with the take's other rows placed.
 *
 * A row the document names in the Trash goes into the index's Trash here, ahead of the take's own write of the
 * Trash, which comes after the records and, in a landing in parts, in a later part. The Trash's file writes such a
 * row, so it is no block of the shared node (`../org-sync/shared-blocks.ts`), and the workspace's document goes on
 * keeping its record. Left for the later write, the row read as a shared block in between, and the translator took
 * its record out of the document on every computer.
 */
export function adoptRooms(db: Database, side: DocumentSide, rooms: ReadonlySet<string> | undefined, now: number): Adopted {
  const adopted: Adopted = { settings: 0, unplaced: [], ended: [] }
  if (rooms === undefined || rooms.size === 0) return adopted
  const inTrash = statement(db, 'SELECT 1 FROM trash WHERE block_id = ?')
  const trash = statement(db, 'INSERT OR IGNORE INTO trash (block_id, trashed_at) VALUES (?, ?)')
  const rowIs = (id: string): AdoptedRow => {
    if (side.record(id) === null) return 'node'
    if (inTrash.get(id) !== undefined) return 'trashed'
    const entry = side.settings(TRASH, id)[0]
    if (entry === undefined) return 'own'
    const at = entry.value['trashed_at']
    adopted.settings += trash.run(id, typeof at === 'number' ? at : now).changes
    return 'trashed'
  }
  for (const node of rooms) {
    const unshared = unshare(db, side, node)
    if (unshared === 'theirs') adopted.ended.push(node)
    if (unshared !== false) {
      adopted.settings++
      continue
    }
    if (writeRoom(db, side, node)) adopted.settings++
    if (sharedRoomOf(db, node) === null) continue
    const out = asSharing(db, () => adoptSharedNode(db, node, rowIs))
    if (out !== false) adopted.unplaced.push(...out)
  }
  return adopted
}

/**
 * A list the document holds under a shared block, which the applier writes none of: the node's document places a
 * shared block's rows. An entry there is a row another computer made under the node before it heard the node was
 * shared. It stays the workspace's own, named in `placed` for the take's filing, since a shared node takes no new
 * row before SN2 (D41).
 */
export function ownRowsListed(db: Database, reader: DocumentReader, entries: readonly DocumentEntry[], placed: Set<string>): 'same' {
  const exists = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  for (const e of entries) if (e.r !== 1 && exists.get(e.b) !== undefined && !reader.inSharedNode(e.b)) placed.add(e.b)
  return 'same'
}

/**
 * A take's rooms named in the first part of a landing in parts (`document.ts`, `applyPart`): the applier moves a
 * node's home before any part reads a record of its rows, which the take leaves out of the document. How many it named.
 */
export function roomsFirst(settings: ReadonlyMap<string, ReadonlySet<string>>, into: Map<string, Set<string>>): number {
  const rooms = settings.get('shared_rooms')
  if (rooms === undefined || rooms.size === 0) return 0
  into.set('shared_rooms', new Set(rooms))
  return rooms.size
}
