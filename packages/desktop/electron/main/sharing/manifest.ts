// A shared node's manifest in the workspace's folder, and the row the index
// keeps for the node (docs/plans/shared-node.md, D9, D11):
// `.aleph/shared/<the node's block id>.json` holds what a load can't rebuild
// and isn't secret, the node's key, the relay's address and when it was
// opened. It syncs with the folder, so a person's other computers learn of
// the node from it. No key, link or secret is ever written to it (D31).
//
// A shared node is one whose file is in `shared/`, which the index reads as a
// block that is its own node in `shared_blocks` (`org-sync/shared-blocks.ts`).
// An open gives each shared node its row in `shared_nodes` and reads the
// relay and the time from the manifest. The row's role, owner and state are
// the sharing service's, read from the room's documents:
//
//   state   `found`, the files hold the node and this computer holds no
//           document of it; `open`, its document and keys are here.
//   role    this person's role in the room, `edit` or `view`.
//   owner   the owner's person key.
//
// Only the computer that writes the folder's files writes a manifest (D11):
// `writeManifest` asks first, and answers false where another computer writes.

import type { Database } from 'better-sqlite3'
import { isRelayUrl, type MemberRole, type PublicKeyHex, type SharedNodeManifest } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { readText, writeCopyText } from '../workspace-files.js'

/** A shared node's manifest, by its path under `.aleph/`. */
const manifestName = (nodeId: string): string => `shared/${nodeId}.json`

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
  const { v, node, relay, opened_at: openedAt } = read as Record<string, unknown>
  if (v !== 1 || typeof node !== 'string' || !HEX_KEY.test(node) || typeof relay !== 'string' || typeof openedAt !== 'string') return null
  return { v: 1, node, relay, opened_at: openedAt }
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
export function writeManifest(folder: string, nodeId: string, manifest: SharedNodeManifest, writes: boolean): boolean {
  if (!writes) return false
  const had = readManifest(folder, nodeId)
  if (had !== null && had.node === manifest.node && had.relay === manifest.relay && had.opened_at === manifest.opened_at) return true
  writeCopyText(
    folder,
    manifestName(nodeId),
    `${JSON.stringify({ v: 1, node: manifest.node, relay: manifest.relay, opened_at: manifest.opened_at }, null, 2)}\n`,
  )
  return true
}

/**
 * At an open: a row in `shared_nodes` for each shared node the index holds,
 * with the relay and the opening time its manifest names. A workspace that
 * shares nothing reads one statement and no file.
 */
export function settleSharedNodes(db: Database, folder: string): void {
  const nodes = statement(db, 'SELECT block_id FROM shared_blocks WHERE block_id = node_id ORDER BY block_id', { pluck: true }).all() as string[]
  if (nodes.length === 0) return
  const add = statement(db, 'INSERT OR IGNORE INTO shared_nodes (node_id) VALUES (?)')
  const tell = statement(db, 'UPDATE shared_nodes SET relay = ?, opened_at = ? WHERE node_id = ? AND (relay IS NOT ? OR opened_at IS NOT ?)')
  for (const node of nodes) {
    add.run(node)
    const manifest = readManifest(folder, node)
    if (manifest !== null) tell.run(manifest.relay, manifest.opened_at, node, manifest.relay, manifest.opened_at)
  }
}

/** The shared nodes the index holds in the state `found`, by their block ids: one statement, and no file read. */
export function foundNodeIds(db: Database): string[] {
  return statement(db, "SELECT node_id FROM shared_nodes WHERE state = 'found' ORDER BY node_id", { pluck: true }).all() as string[]
}

/**
 * Where the shared node `nodeId` is followed, as its manifest in `folder` names it: its room
 * and its relay. Null with no manifest that reads, and for one whose relay is no relay's
 * address. This is how a person's other computer, and a computer set up from a recovery sheet,
 * learn of a node the files hold (D9, D11).
 */
export function foundNode(folder: string, nodeId: string): { room: PublicKeyHex; relay: string } | null {
  const manifest = readManifest(folder, nodeId)
  return manifest !== null && isRelayUrl(manifest.relay) ? { room: manifest.node, relay: manifest.relay } : null
}

/** What the sharing service knows of a shared node, as its row in the index holds it. */
export interface SharedNodeRow {
  node: string
  relay: string
  role: MemberRole
  owner: PublicKeyHex
  openedAt: string
  state: 'found' | 'open'
}

/** The service's word on a shared node written to its row, made when the index holds none. */
export function setSharedNode(db: Database, row: SharedNodeRow): void {
  statement(
    db,
    `INSERT INTO shared_nodes (node_id, relay, role, owner, opened_at, state) VALUES (@node, @relay, @role, @owner, @openedAt, @state)
     ON CONFLICT(node_id) DO UPDATE SET relay = excluded.relay, role = excluded.role, owner = excluded.owner, opened_at = excluded.opened_at, state = excluded.state
     WHERE relay IS NOT excluded.relay OR role IS NOT excluded.role OR owner IS NOT excluded.owner OR opened_at IS NOT excluded.opened_at OR state IS NOT excluded.state`,
  ).run(row)
}
