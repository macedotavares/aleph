// The shared nodes the folder holds, as the index lists them
// (docs/plans/shared-node-live.md, D9): `shared_nodes`, a row a node.
//
// A shared node is one whose file is in `shared/`, which the index reads as a
// block that is its own node in `shared_blocks` (`org-sync/shared-blocks.ts`).
// Beside the file, `.aleph/shared/<the node's id>.json` holds what a load
// can't rebuild and isn't secret: the node's key, the relay's address and
// when it was opened. An open gives each shared node its row here and reads
// the relay and the time from the manifest. A row's role, owner and state are
// the sharing service's, read from the room's documents: an open leaves them
// as they are, and a row whose node the files no longer hold stays for that
// service to settle.

import type { Database } from 'better-sqlite3'
import type { SharedNodeManifest } from '@aleph/shared'
import { statement } from './db/statements.js'
import { readText } from './workspace-files.js'

/** A shared node's manifest, by its path under `.aleph/`. */
const sharedManifestName = (nodeId: string): string => `shared/${nodeId}.json`

const HEX_KEY = /^[0-9a-f]{64}$/u

/** A manifest's text read: null for one that isn't a version 1 manifest. */
function parseSharedManifest(text: string): SharedNodeManifest | null {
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
function readSharedManifest(folder: string, nodeId: string): SharedNodeManifest | null {
  const found = readText(folder, sharedManifestName(nodeId))
  return found.kind === 'text' ? parseSharedManifest(found.text) : null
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
    const manifest = readSharedManifest(folder, node)
    if (manifest !== null) tell.run(manifest.relay, manifest.opened_at, node, manifest.relay, manifest.opened_at)
  }
}
