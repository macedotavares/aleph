// A shared node's manifest in the workspace's folder, and the rows the index
// keeps for the node (docs/plans/shared-node.md, D9, D11):
// `.aleph/shared/<the node's block id>.json` holds what a load can't rebuild
// and isn't secret: the node's key, the relay's address, when it was opened
// and the stay of it this person holds (docs/plans/accepted-stay.md). No key,
// link or secret is ever written to it (D31).
//
// The index holds the same four facts in `shared_rooms`, with whose the node
// is (`owner` and `theirs`). That row is this computer's own. The stays the
// person holds go in `shared_stays`, which the workspace's document keeps
// (`../document/reader.ts`), so a node shared or joined on one of a person's
// computers reaches the others by their logs, as every other edit does,
// while they run, and a take writes the room's row from them. The manifest is the folder's copy of
// the row: the computer that writes the folder's files writes it from the row
// (`writeManifests`), whichever computer shared the node, and a computer that
// opens a folder whose document it holds no part of reads the row from it
// (`settleSharedNodes`): one set up from a recovery sheet beside a copy of
// the folder.
//
// A shared node is one whose file is in `shared/`, which the index reads as a
// block that is its own node in `shared_blocks` (`org-sync/shared-blocks.ts`).
// `shared_nodes` holds what is this computer's own for each, written by the
// sharing service from the room's documents:
//
//   state   `found`, the files or the workspace's document name the node and
//           this computer holds no document of it; `open`, its document and
//           keys are here; `ended`, it is no longer shared with this person,
//           and this computer is making their copy of it, which takes
//           milliseconds as a rule (docs/plans/kept-copy.md, decision 10).
//   role    this person's role in the room, `edit` or `view`.
//
// Only the computer that writes the folder's files writes a manifest (D11):
// `writeManifest` asks first, and answers false where another computer writes.
// Its save lands the manifest with the node's file, in one list of renames
// (`manifestChanges`, docs/plans/network-1-people.md, 1b.1, point 12), and
// the settle repairs it after the writer role moves to another computer.

import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, sharedIdOf } from '@aleph/org'
import { isRelayUrl, type MemberRole, type PublicKeyHex, type SharedNodeManifest } from '@aleph/shared'
import { holdStay, setSharedRoom, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { adoptSharedNode } from '../services/shared-home.js'
import { unplacedNodes } from '../services/shared-placed.js'
import { readText, writeCopyText } from '../workspace-files.js'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { keptAsTheirs } from './node-store.js'

/** A shared node's manifest, by its path under `.aleph/`. */
const manifestName = (nodeId: string): string => `shared/${nodeId}.json`

/** A manifest's text, as every writer of it writes it. */
const manifestText = ({ node, relay, opened_at: openedAt, stay }: SharedNodeManifest): string =>
  `${JSON.stringify({ v: 1, node, relay, opened_at: openedAt, stay }, null, 2)}\n`

/** Whether the manifest `had` read already holds `manifest`. */
const holds = (had: SharedNodeManifest | null, manifest: SharedNodeManifest): boolean =>
  had !== null && had.node === manifest.node && had.relay === manifest.relay && had.opened_at === manifest.opened_at && had.stay === manifest.stay

const HEX_KEY = /^[0-9a-f]{64}$/u

/** A manifest's text read: null for one that isn't a version 1 manifest. */
function parseManifest(text: string): SharedNodeManifest | null {
  let read: unknown
  try {
    read = JSON.parse(text)
  } catch {
    // why: a file that isn't JSON is no manifest, which the caller reads as none; the file is left as it is.
    return null
  }
  if (typeof read !== 'object' || read === null) return null
  const { v, node, relay, opened_at: openedAt, stay } = read as Record<string, unknown>
  if (v !== 1 || typeof node !== 'string' || !HEX_KEY.test(node) || typeof relay !== 'string' || typeof openedAt !== 'string') return null
  if (typeof stay !== 'number' || !Number.isSafeInteger(stay) || stay < 0) return null
  return { v: 1, node, relay, opened_at: openedAt, stay }
}

/** The manifest of the shared node `nodeId` in `folder`; null with none that reads. */
function readManifest(folder: string, nodeId: string): SharedNodeManifest | null {
  const found = readText(folder, manifestName(nodeId))
  return found.kind === 'text' ? parseManifest(found.text) : null
}

/**
 * Writes the manifest of the shared node `nodeId` into `folder`, when this
 * computer writes the folder's files (`writes`, the session's `role.writing`)
 * and the file doesn't hold it already. False where another computer writes:
 * the caller writes it when the role comes here.
 */
function writeManifest(folder: string, nodeId: string, manifest: SharedNodeManifest, writes: boolean): boolean {
  if (!writes) return false
  if (holds(readManifest(folder, nodeId), manifest)) return true
  writeCopyText(folder, manifestName(nodeId), manifestText(manifest))
  return true
}

/**
 * The manifests a save lands beside the org files it writes, by their path in
 * the folder (docs/plans/network-1-people.md, 1b.1, point 12). `paths` are the
 * save's files, null for each it removes. For each `shared/<id>.org` it
 * writes, the manifest built from the room's row, unless the folder's
 * manifest reads the same already or the index holds no room for the node.
 * For each it removes, the manifest's removal. A save that writes no
 * `shared/` file reads no statement and no file.
 */
export function manifestChanges(db: Database, folder: string, paths: ReadonlyMap<string, unknown>): Map<string, string | null> {
  const beside = new Map<string, string | null>()
  for (const [path, text] of paths) {
    const nodeId = sharedIdOf(path)
    if (nodeId === null) continue
    const at = `${SETTINGS_DIR}/${manifestName(nodeId)}`
    if (text === null) {
      beside.set(at, null)
      continue
    }
    const room = sharedRoomOf(db, nodeId)
    if (room === null) continue
    const manifest: SharedNodeManifest = { v: 1, node: room.room, relay: room.relay, opened_at: room.openedAt, stay: room.stay }
    if (!holds(readManifest(folder, nodeId), manifest)) beside.set(at, manifestText(manifest))
  }
  return beside
}

/** The manifest of a node its owner stopped sharing, removed from `folder` where this computer writes the folder's files. */
export function removeManifest(folder: string, nodeId: string, writes: boolean): void {
  if (writes) rmSync(join(folder, SETTINGS_DIR, manifestName(nodeId)), { force: true })
}

/**
 * The shared nodes the index holds, each given its row in `shared_nodes`, and
 * its room from its manifest where the index holds none: at an open, and
 * whenever the sharing service settles. It asks for the nodes that lack
 * either, so a workspace that shares nothing, and one whose nodes are all
 * known, read one statement and no file.
 */
export function settleSharedNodes(db: Database, folder: string): void {
  // A shared node is a block placed under the Shared node, which the placements' index by parent reads at no cost for a workspace that shares nothing.
  const lacking = statement(
    db,
    `SELECT p.block_id AS node, n.node_id IS NULL AS unlisted, r.node_id IS NULL AS roomless FROM placements p
     LEFT JOIN shared_nodes n ON n.node_id = p.block_id LEFT JOIN shared_rooms r ON r.node_id = p.block_id
     WHERE p.parent_id = ? AND (n.node_id IS NULL OR r.node_id IS NULL) ORDER BY p.block_id`,
  ).all(SHARED_BLOCK_ID) as Array<{ node: string; unlisted: number; roomless: number }>
  for (const { node, unlisted, roomless } of lacking) {
    if (unlisted === 1) statement(db, 'INSERT OR IGNORE INTO shared_nodes (node_id) VALUES (?)').run(node)
    if (roomless === 0) continue
    const manifest = readManifest(folder, node)
    // A manifest doesn't say whose the node is: the sharing service writes it once the room's documents do.
    if (manifest === null) continue
    setSharedRoom(db, node, { room: manifest.node, relay: manifest.relay, openedAt: manifest.opened_at, owner: null, theirs: false, stay: manifest.stay })
  }
}

/**
 * Each manifest written from its row in `shared_rooms`, where this computer
 * writes the folder's files (`writes`) and the folder's file doesn't hold the
 * row already. `written` names the nodes whose manifest this run wrote or
 * found right, which are read no more. A workspace that shares nothing reads
 * one statement and no file.
 */
export function writeManifests(db: Database, folder: string, writes: boolean, written: Set<string>): void {
  if (!writes) return
  const rows = statement(db, 'SELECT node_id, room, relay, opened_at, stay FROM shared_rooms ORDER BY node_id').all() as Array<{
    node_id: string
    room: string
    relay: string
    opened_at: string
    stay: number
  }>
  // Someone else's node the outline holds nowhere has nothing in the folder, its manifest included (`../services/shared-placed.ts`).
  const unplaced = rows.length === 0 ? new Set<string>() : unplacedNodes(db)
  for (const row of rows) {
    const key = `${row.node_id} ${row.room} ${row.relay} ${row.opened_at} ${String(row.stay)}`
    if (unplaced.has(row.node_id)) {
      // One taken out of its last place: the manifest its placing wrote goes with its file.
      if (written.delete(key) || readManifest(folder, row.node_id) !== null) removeCopy(folder, manifestName(row.node_id))
      continue
    }
    if (written.has(key)) continue
    if (writeManifest(folder, row.node_id, { v: 1, node: row.room, relay: row.relay, opened_at: row.opened_at, stay: row.stay }, true)) written.add(key)
  }
}

/** The file `name` in `folder`'s `.aleph/` removed, where the folder is still a workspace's. */
function removeCopy(folder: string, name: string): void {
  if (existsSync(join(folder, 'home.org'))) rmSync(join(folder, SETTINGS_DIR, name), { force: true })
}

/** A shared node this computer holds no document of, with where its room is followed. */
export interface FoundNode {
  node: string
  room: PublicKeyHex
  relay: string
}

/**
 * The shared nodes whose room the index names and whose document this
 * computer doesn't hold: the files hold the node, or the workspace's document
 * named it, on a person's other computer and on one set up from a recovery
 * sheet (D9, D11). A node marked `ended` is left out: the room's row names
 * the stay that ended, which is all its copy's ids need, and the copy is made
 * with no word from the relay (`endings.ts`, `finishEnded`). One whose relay is
 * no relay's address is left out. One statement, and no file read.
 */
export function foundNodes(db: Database): FoundNode[] {
  const rows = statement(
    db,
    `SELECT r.node_id AS node, r.room, r.relay FROM shared_rooms r LEFT JOIN shared_nodes n ON n.node_id = r.node_id
     WHERE n.state IS NOT 'open' AND n.state IS NOT 'ended' ORDER BY r.node_id`,
  ).all() as FoundNode[]
  return rows.filter((row) => HEX_KEY.test(row.room) && isRelayUrl(row.relay))
}

/** The shared nodes the index holds, out of the Trash, whose document this computer doesn't hold and waits for: one statement, by the placements' index. A node no longer shared waits for none. */
export function awaitedNodes(db: Database): string[] {
  return statement(
    db,
    `SELECT p.block_id FROM placements p LEFT JOIN shared_nodes n ON n.node_id = p.block_id
     WHERE p.parent_id = ? AND n.state IS NOT 'open' AND n.state IS NOT 'ended' AND p.block_id NOT IN (SELECT block_id FROM trash)
     ORDER BY p.block_id`,
    { pluck: true },
  ).all(SHARED_BLOCK_ID) as string[]
}

/**
 * The nodes the workspace's document names as shared that this index still
 * holds as the person's own, out of the Trash: another of their computers
 * shared each, and its home moves to the Shared node here too
 * (`../services/shared-home.ts`, `adoptSharedNode`). None in a workspace that
 * shares nothing, at the cost of one statement.
 */
function unadoptedNodes(db: Database): string[] {
  return statement(
    db,
    `SELECT r.node_id FROM shared_rooms r JOIN blocks b ON b.id = r.node_id
     WHERE NOT EXISTS (SELECT 1 FROM shared_blocks s WHERE s.block_id = r.node_id)
       AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = r.node_id) ORDER BY r.node_id`,
    { pluck: true },
  ).all() as string[]
}

/**
 * The nodes `unadoptedNodes` names given their home under the Shared node, in
 * one transaction that no window hears of and the guard lets through.
 */
function adoptOwnNodes(db: Database, ids: readonly string[], asNoWindow: <T>(fn: () => T) => T): void {
  asNoWindow(() => {
    asSharing(db, () => {
      db.transaction(() => {
        for (const id of ids) adoptSharedNode(db, id, () => 'node')
      })()
    })
  })
}

/**
 * The index's rows for the shared nodes brought in line with what it holds (`settleSharedNodes`), and a node the
 * workspace's document names as shared that the index holds as the person's own given its home under the Shared
 * node: an index built again from files written before the node was shared, on a computer that doesn't write them.
 * The document's applier does the same as a take lands (`../document/applier.ts`); a workspace where neither has
 * anything to do reads two statements. Someone else's node is left out: its rows are made from its document (`lostRows`).
 */
export async function settleRooms(
  ctx: Ctx,
  { folder, indexDir, person }: { folder: string; indexDir: string; person: PublicKeyHex },
  { asNoWindow, announce }: { asNoWindow: <T>(fn: () => T) => T; announce: () => void },
): Promise<void> {
  settleSharedNodes(ctx.db, folder)
  const ids = unadoptedNodes(ctx.db).filter((id) => !keptAsTheirs(indexDir, id, person))
  if (ids.length === 0) return
  const adopt = (): void => {
    adoptOwnNodes(ctx.db, ids, asNoWindow)
    ctx.requestOrgSync()
  }
  if (ctx.line === undefined) adopt()
  else await ctx.line.turn(adopt)
  announce()
}

/** What the sharing service knows of a shared node, as the index holds it. */
export interface SharedNodeRow extends SharedRoom {
  node: string
  role: MemberRole
  /** The owner's person key, which goes into the room's row with `theirs` (`../db/shared-rows.ts`). */
  owner: PublicKeyHex
  state: 'found' | 'open'
}

/**
 * The service's word on a shared node written to its rows, made when the index holds none, and the stay the room's row
 * names recorded as the person's (`holdStay`). A node marked `ended` keeps its mark until its copy is made
 * (`markEnded`). A room's row of the same room keeps its stay, since a later grant in the log doesn't say this person
 * accepted it (docs/plans/accepted-stay.md, R1).
 */
export function setSharedNode(db: Database, row: SharedNodeRow): void {
  statement(
    db,
    `INSERT INTO shared_nodes (node_id, role, state) VALUES (@node, @role, @state)
     ON CONFLICT(node_id) DO UPDATE SET role = excluded.role, state = excluded.state
     WHERE state IS NOT 'ended' AND (role IS NOT excluded.role OR state IS NOT excluded.state)`,
  ).run({ node: row.node, role: row.role, state: row.state })
  // Whose the node is goes with its room, which a transaction keeps its read of (`setSharedRoom` forgets it).
  const had = sharedRoomOf(db, row.node)
  const stay = had !== null && had.room === row.room ? had.stay : row.stay
  holdStay(db, row.node, { room: row.room, relay: row.relay, openedAt: row.openedAt, owner: row.owner, theirs: row.theirs, stay })
}

/**
 * The shared node `nodeId` marked as no longer shared with this person, while this computer makes their copy of it
 * (docs/plans/kept-copy.md, decision 10): every change to it is refused meanwhile (`../services/shared-guard.ts`), so
 * nothing typed in that moment is lost, and a start finds the mark and finishes the copy (`endings.ts`). Its room
 * stays in the index until then, since a computer that holds no document of it asks the relay with it.
 */
export function markEnded(db: Database, nodeId: string): void {
  statement(
    db,
    "INSERT INTO shared_nodes (node_id, role, state) VALUES (?, 'view', 'ended') ON CONFLICT(node_id) DO UPDATE SET state = 'ended', role = 'view'",
  ).run(nodeId)
}

/** The shared nodes the index marks `ended` (`markEnded`), whose copies this computer has still to finish. */
export function endedIds(db: Database): string[] {
  return statement(db, "SELECT node_id FROM shared_nodes WHERE state = 'ended' ORDER BY node_id", { pluck: true }).all() as string[]
}

/** Whether the index marks the shared node `nodeId` `ended`. */
export const isEnded = (db: Database, nodeId: string): boolean =>
  statement(db, "SELECT 1 FROM shared_nodes WHERE node_id = ? AND state = 'ended'").get(nodeId) !== undefined

/** Who hears that another of the person's computers named a shared node's room in a workspace's index: the sharing service. */
const takenListeners = new Set<(folder: string) => void>()

/** `fn` hears each workspace whose rooms another computer's writes changed; the returned function stops it. */
export function onRoomsTaken(fn: (folder: string) => void): () => void {
  takenListeners.add(fn)
  return () => takenListeners.delete(fn)
}

/** Another computer's rooms reached the index of the workspace in `folder` (`session/devices.ts`). */
export function roomsTaken(folder: string): void {
  for (const fn of takenListeners) fn(folder)
}
