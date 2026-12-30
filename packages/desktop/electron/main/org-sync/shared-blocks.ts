// The blocks of the nodes shared with other people, as the index names them
// (docs/plans/shared-node.md, D5, D8): `shared_blocks` holds every block
// whose heading a shared node's file writes, with its node.
//
// A shared node's home is the Shared node, and its file is `shared/<its
// id>.org`. Its file writes the node, each row whose heading stands under it,
// and each value that lives in a field of one of those. A row placed under it
// whose heading another file writes (a clone of a node that lives elsewhere)
// is a link line there, and no shared block. The table is read from the index
// with the writer's own walk (`IndexFiles`), so it names the blocks the files
// cut into `shared/`, whatever wrote the index: a load, a reload, or the
// service that shares a node.
//
// A row made, moved, sent to the Trash or brought back under a shared row
// joins the table or leaves it in the same write (`settleSharedAt`, SN2), by
// the same rule read for that row and the rows under it alone: the workspace's
// document reads the table when the write has answered, and would keep a
// record of a shared row it found missing here.
//
// The workspace's document keeps no record of a block named here
// (`../document/reader.ts`), a text in one makes no node for a link to a block
// gone (`./load.ts`, pass 5), and the services refuse the changes to one that
// don't travel yet (`../services/shared-guard.ts`).

import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, sharedFile } from '@aleph/org'
import { present } from '@aleph/shared'
import { forgetShared, sharedAmong, sharesAny } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { runSteps } from '../services/write-line.js'
import { IndexFiles } from './file-scope.js'

/** The nodes under the Shared node, out of the trash: none in a workspace that shares nothing. */
function nodesUnderShared(db: Database): string[] {
  return statement(db, 'SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position, rowid', {
    pluck: true,
  }).all(SHARED_BLOCK_ID) as string[]
}

/** The blocks a stepped fill reads or writes between two places it may pause (`fillSharedBlocksSteps`). */
const STEP_BLOCKS = 64

/** `sharedBlocksOf` as steps: a place to pause every `STEP_BLOCKS` blocks walked. */
function* sharedBlocksSteps(db: Database): Generator<number, Map<string, string>, void> {
  const out = new Map<string, string>()
  const nodes = nodesUnderShared(db)
  if (nodes.length === 0) return out
  const where = new IndexFiles(db)
  const rows = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid', { pluck: true })
  const values = statement(
    db,
    'SELECT DISTINCT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id IS NOT NULL',
    { pluck: true },
  )
  let walked = 0
  /** The blocks `file` writes under `node`, walked from it. */
  function* walkFrom(node: string, file: string): Generator<number, void, void> {
    const walk = [node]
    while (walk.length > 0) {
      const id = present(walk.pop())
      for (const below of [...(rows.all(id) as string[]), ...(values.all(id) as string[])]) {
        if (out.has(below) || where.headingFile(below) !== file) continue
        out.set(below, node)
        walk.push(below)
      }
      if (++walked % STEP_BLOCKS === 0) yield 0
    }
  }
  for (const node of nodes) {
    const file = sharedFile(node)
    if (out.has(node) || where.headingFile(node) !== file) continue
    out.set(node, node)
    yield* walkFrom(node, file)
  }
  return out
}

/** Each block a shared node's file writes as a heading, with its node, read from the index as the writer cuts it. */
export function sharedBlocksOf(db: Database): Map<string, string> {
  return runSteps(sharedBlocksSteps(db))
}

/**
 * `shared_blocks` brought in line with the index: a row for each block a
 * shared node's file writes. It writes only what differs, so a workspace that
 * shares nothing, or one whose shared nodes stand as they stood, writes
 * nothing. The blocks that joined and the blocks that left.
 */
export function fillSharedBlocks(db: Database): { joined: string[]; left: string[] } {
  return runSteps(fillSharedBlocksSteps(db))
}

/**
 * `fillSharedBlocks` as a large write's steps (`../services/write-line.ts`),
 * for the share of a node of many rows: a place to pause every `STEP_BLOCKS`
 * blocks walked or written. Each yield gives 0: the fill has no count of its
 * own, and the write it is part of tells its own. What the transaction read
 * of the table is dropped before every pause that follows a write, since the
 * windows' change set is read between two slices.
 */
export function* fillSharedBlocksSteps(db: Database): Generator<number, { joined: string[]; left: string[] }, void> {
  const now = yield* sharedBlocksSteps(db)
  const held = new Map(
    (statement(db, 'SELECT block_id, node_id FROM shared_blocks').raw().all() as Array<[string, string]>).map(([block, node]) => [block, node]),
  )
  const joined: string[] = []
  const left: string[] = []
  if (now.size === 0 && held.size === 0) return { joined, left }
  const drop = statement(db, 'DELETE FROM shared_blocks WHERE block_id = ?')
  const put = statement(db, 'INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?) ON CONFLICT(block_id) DO UPDATE SET node_id = excluded.node_id')
  let wrote = 0
  for (const id of held.keys()) {
    if (now.has(id)) continue
    drop.run(id)
    left.push(id)
    if (++wrote % STEP_BLOCKS !== 0) continue
    forgetShared(db)
    yield 0
  }
  for (const [id, node] of now) {
    const was = held.get(id)
    if (was === node) continue
    put.run(id, node)
    if (was === undefined) joined.push(id)
    if (++wrote % STEP_BLOCKS !== 0) continue
    forgetShared(db)
    yield 0
  }
  // What this transaction read of the table no longer stands (`../db/shared-rows.ts`).
  forgetShared(db)
  return { joined, left }
}

/** The blocks `ids`, deleted for good, taken out of `shared_blocks`: nothing is left to read where they stood. */
export function dropSharedBlocks(db: Database, ids: readonly string[]): void {
  if (ids.length === 0 || !sharesAny(db) || sharedAmong(db, ids).size === 0) return
  statement(db, 'DELETE FROM shared_blocks WHERE block_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(ids))
  forgetShared(db)
}

/**
 * `shared_blocks` brought in line for the row `id` and the rows under it,
 * after a write that made it, sent it to the Trash or brought it back: each
 * is a block of the shared node whose file writes its heading now, as the
 * whole fill reads it. The nodes asked about are the ones `around` are
 * blocks of: the row itself and the rows it is placed under, unless the
 * caller names them. They are asked of what the transaction read already
 * (`sharedAmong`), so a write of a thousand rows outside every shared node
 * reads the table once. The walk goes under a row only where the row joined
 * or left. The blocks that joined and the blocks that left.
 */
export function settleSharedAt(db: Database, id: string, around?: ReadonlyArray<string | null>): { joined: string[]; left: string[] } {
  const joined: string[] = []
  const left: string[] = []
  if (!sharesAny(db)) return { joined, left }
  const asked = around ?? [id, ...(statement(db, 'SELECT parent_id FROM placements WHERE block_id = ?', { pluck: true }).all(id) as Array<string | null>)]
  const nodes = new Set(
    sharedAmong(
      db,
      asked.filter((block) => block !== null),
    ).values(),
  )
  if (nodes.size === 0) return { joined, left }
  const where = new IndexFiles(db)
  const heldBy = statement(db, 'SELECT node_id FROM shared_blocks WHERE block_id = ?', { pluck: true })
  const rows = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid', { pluck: true })
  const values = statement(
    db,
    'SELECT DISTINCT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id IS NOT NULL',
    { pluck: true },
  )
  const drop = statement(db, 'DELETE FROM shared_blocks WHERE block_id = ?')
  const put = statement(db, 'INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?) ON CONFLICT(block_id) DO UPDATE SET node_id = excluded.node_id')
  /** One row read against `node`: joined, left, or as it was, when the walk stops there. */
  const settle = (at: string, node: string, file: string): boolean => {
    const inFile = where.headingFile(at) === file
    if (inFile === (heldBy.get(at) === node)) return false
    if (inFile) {
      put.run(at, node)
      joined.push(at)
    } else {
      drop.run(at)
      left.push(at)
    }
    return true
  }
  for (const node of nodes) {
    const file = sharedFile(node)
    const seen = new Set<string>()
    const walk = [id]
    for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
      if (seen.has(at)) continue
      seen.add(at)
      if (settle(at, node, file)) walk.push(...(rows.all(at) as string[]), ...(values.all(at) as string[]))
    }
  }
  if (joined.length > 0 || left.length > 0) forgetShared(db)
  return { joined, left }
}
