// A shared node's stays as a take brings them (`shared_stays` and `shared_stays_ended`, docs/plans/accepted-stay.md,
// R4): what the applier does first, before it reads which records the take left out. The room's row
// (`shared_rooms`) is this computer's own, and here it is written from the stays.
//
// The workspace's document keeps no record of a shared block (docs/plans/shared-node.md, D5), so the log of the
// computer that shared a node carries the share as records deleted, with the node's stay. A computer that wrote those
// deletes into its index dropped the node's rows as rows gone for good. Here the room's row is written first, from
// the stay the node is in now, and a node this index holds as the person's own is given its home under the Shared
// node in the same transaction (`adoptSharedNode`): its rows then read as their shared node's document's to keep, and
// the take leaves them and the lists under them as they stand. The sharing service follows the room once the take
// has landed (`session/devices.ts`, `roomsTaken`).
//
// Only a mark ends a stay here (decision 8). A stay's row missing from the document ends nothing. When the stay this
// index holds is marked and the person accepted a later stay of the same room, the row moves to it and nothing ends
// (decision 9). When no later stay stands, the stay ended:
//
// - The person's own node ends the way round a share does (docs/plans/shared-node.md, SN4 step 3): the computer that
//   stopped sharing it wrote the node's records back into the workspace's document. Its home leaves the Shared node
//   first (`moveHomeFromShared`), so its rows read as the workspace's own before the take's records are read, and the
//   take writes them as any row's. Left shared here, this computer's translator took the records out of the document
//   again, and every computer lost the rows. A stay of it in another room, shared since, is then written. The sharing
//   service lets the node's document go once the take has landed (`../sharing/unshared.ts`).
// - Someone else's node is marked `ended` (docs/plans/kept-copy.md, decision 11), and its rows and its room's row stay
//   in this index as they stand: the sharing service makes the copy under the ids of the stay the row names
//   (`../sharing/endings.ts`, `finishEnded`), and points what only this computer holds at it.

import type { Database } from 'better-sqlite3'
import { present, type DocumentEntry } from '@aleph/shared'
import { currentStay, setSharedRoom, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { asSharing } from '../services/shared-guard.js'
import { adoptSharedNode, moveHomeFromShared, type AdoptedRow } from '../services/shared-home.js'
import { markEnded } from '../sharing/manifest.js'
import type { DocumentSide } from './document-side.js'
import { SETTINGS, type DocumentReader } from './reader.js'

const STAYS = present(SETTINGS.find((t) => t.table === 'shared_stays'))
const ENDED = present(SETTINGS.find((t) => t.table === 'shared_stays_ended'))
const TRASH = present(SETTINGS.find((t) => t.table === 'trash'))

/** What the adoption of a take's stays did. */
export interface Adopted {
  /** The rooms' rows written, and the Trash's entries written ahead of the take's own write of the Trash. */
  settings: number
  /** The rows taken out of an adopted node: the workspace's own, for the take's filing. */
  unplaced: string[]
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** A stay's key as the document keeps it, `<node>/<room>/<stay>`. */
const keyOf = (node: string, room: string, stay: number): string => `${node}/${room}/${String(stay)}`

/** What the document says of the node `node`: its stays, each as a room's row would hold it, and the keys of the stays that ended. */
interface Stays {
  stays: SharedRoom[]
  ended: Set<string>
}

/**
 * The node's stays and marks as the document holds them. The document leaves a null column out of its row, so an owner
 * it lacks reads as unknown. A row the document holds half of is left out.
 */
function staysIn(side: DocumentSide, node: string): Stays {
  const stays: SharedRoom[] = []
  for (const { key, value } of side.settings(STAYS, node)) {
    const [, room, number] = key.split('/')
    const stay = Number(number)
    const [relay, openedAt] = [text(value['relay']), text(value['opened_at'])]
    if (room === undefined || !Number.isSafeInteger(stay) || relay === null || openedAt === null) continue
    stays.push({ room, relay, openedAt, owner: text(value['owner']), theirs: value['theirs'] === 1, stay })
  }
  return { stays, ended: new Set(side.settings(ENDED, node).map(({ key }) => key)) }
}

const sameRoom = (a: SharedRoom, b: SharedRoom): boolean =>
  a.room === b.room && a.relay === b.relay && a.openedAt === b.openedAt && a.owner === b.owner && a.theirs === b.theirs && a.stay === b.stay

/**
 * Rule R4 for one node whose stays the take named, in the take's transaction. `had` is the room's row the index holds.
 * Answers what it did: `wrote` a room's row, `ended` the stay the row names, or `same`.
 */
function adoptStays(db: Database, node: string, had: SharedRoom | null, { stays, ended }: Stays): 'wrote' | 'ended' | 'same' {
  const current = currentStay(stays.filter((one) => !ended.has(keyOf(node, one.room, one.stay))))
  if (had === null) {
    if (current === null) return 'same'
    setSharedRoom(db, node, current)
    return 'wrote'
  }
  // A later stay of the room the index holds, which the person accepted on another computer: the row moves to it, and nothing ends.
  if (current !== null && current.room === had.room && current.stay > had.stay) {
    setSharedRoom(db, node, current)
    return 'wrote'
  }
  if (ended.has(keyOf(node, had.room, had.stay))) {
    if (had.theirs) {
      markEnded(db, node)
      return 'ended'
    }
    // A node this index never gave its home under the Shared node loses its room's row all the same.
    if (asSharing(db, () => moveHomeFromShared({ db, requestOrgSync: () => undefined }, node)) === false)
      statement(db, 'DELETE FROM shared_rooms WHERE node_id = ?').run(node)
    if (current !== null && current.room !== had.room) setSharedRoom(db, node, current)
    return 'wrote'
  }
  const same = stays.find((one) => one.room === had.room && one.stay === had.stay && !ended.has(keyOf(node, one.room, one.stay)))
  if (same === undefined || sameRoom(same, had)) return 'same'
  setSharedRoom(db, node, same)
  return 'wrote'
}

/**
 * The nodes whose stays a take named (`stays` and `ended`, by their nodes), each brought to rule R4, and each node this
 * index holds a room for and holds as the person's own given its home under the Shared node. A row under it that the
 * document still keeps a record of is the workspace's own: its place there goes, unless the Trash holds it, and its
 * filing follows with the take's other rows placed. The room's row is written with `setSharedRoom` alone: the take
 * writes the two tables of stays itself afterwards.
 *
 * A row the document names in the Trash goes into the index's Trash here, ahead of the take's own write of the
 * Trash, which comes after the records and, in a landing in parts, in a later part. The Trash's file writes such a
 * row, so it is no block of the shared node (`../org-sync/shared-blocks.ts`), and the workspace's document goes on
 * keeping its record. Left for the later write, the row read as a shared block in between, and the translator took
 * its record out of the document on every computer.
 */
export function adoptRooms(
  db: Database,
  side: DocumentSide,
  stays: ReadonlySet<string> | undefined,
  ended: ReadonlySet<string> | undefined,
  now: number,
): Adopted {
  const adopted: Adopted = { settings: 0, unplaced: [] }
  const nodes = new Set([...(stays ?? []), ...(ended ?? [])])
  if (nodes.size === 0) return adopted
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
  for (const node of nodes) {
    const did = adoptStays(db, node, sharedRoomOf(db, node), staysIn(side, node))
    if (did !== 'same') adopted.settings++
    if (did === 'ended' || sharedRoomOf(db, node) === null) continue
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
 * A take's stays and marks named in the first part of a landing in parts (`document.ts`, `applyPart`): the applier
 * moves a node's home before any part reads a record of its rows, which the take leaves out of the document. How many
 * it named. The rows the person moved out of a node (`shared_taken_out`) land in their turn: a row the node's document
 * drops before its mark lands goes to the Trash, and the settle after the landing takes it out for good
 * (`../sharing/endings.ts`, `dropTakenOut`), as `shared-taken-out.test.ts` holds for a mark that comes late.
 */
export function roomsFirst(settings: ReadonlyMap<string, ReadonlySet<string>>, into: Map<string, Set<string>>): number {
  let named = 0
  for (const table of ['shared_stays', 'shared_stays_ended']) {
    const nodes = settings.get(table)
    if (nodes === undefined || nodes.size === 0) continue
    into.set(table, new Set(nodes))
    named += nodes.size
  }
  return named
}
