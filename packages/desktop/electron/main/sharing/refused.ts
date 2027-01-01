// The rows of a shared node this computer refuses, because it holds a block of their id outside the node
// (docs/plans/network.md, section 5: a shared node can never write to a row outside it). A hostile member can give a
// row any id, and an id is no secret: a mention carries it.
//
// The document lists such a row and the index doesn't: its place, its text and the rows under it are left out, and its
// entry stays in the document, since it is another member's to keep. The person's own other computer meets the same
// shape in good faith. A row moved into the node on one computer reaches the other by two documents, the node's and
// the workspace's, and where the node's comes first the outline there still holds the row. So a refused row waits: it
// is taken once the index lets go of the block (`touched.ts` hears it, `translate.ts` takes it).
//
// The node's store keeps which rows wait and under which parent. The index alone can't say it: a row this person
// moved out of the node reads the same there, and that one goes from the document.

import type { Database } from 'better-sqlite3'
import type { DocumentEntry } from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { reconcileLibraryFiling } from '../services/library-filing.js'
import type { SharedDocument } from './shared-document.js'

/** Where the node's store keeps the rows refused, by the parent that lists them. */
const REFUSED = 'refused-rows'

/** The rows refused, by the parent that lists them. */
export type Refused = Map<string, Set<string>>

export function refusedOf(document: SharedDocument): Refused {
  const kept = JSON.parse(document.meta(REFUSED) ?? '[]') as Array<[string, string[]]>
  return new Map(kept.map(([parent, ids]) => [parent, new Set(ids)]))
}

export function keepRefused(document: SharedDocument, refused: Refused): void {
  const kept = [...refused].filter(([, ids]) => ids.size > 0).map(([parent, ids]) => [parent, [...ids]])
  document.setMeta(REFUSED, kept.length === 0 ? null : JSON.stringify(kept))
}

/** Whether the index holds `id` in its Trash. */
const inTrash = (db: Database, id: string): boolean => statement(db, 'SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined

/** Whether a place of `id` leads up to `node`: a row in the Trash that does went there from the node. */
function leadsTo(db: Database, id: string, node: string): boolean {
  return (
    statement(
      db,
      `WITH RECURSIVE up(id) AS (
         SELECT @id
         UNION SELECT p.parent_id FROM up JOIN placements p ON p.block_id = up.id WHERE p.parent_id IS NOT NULL)
       SELECT 1 FROM up WHERE id = @node`,
    ).get({ id, node }) !== undefined
  )
}

/** Whether the index holds the block `id` as no row of `node`'s: elsewhere in the outline, in another shared node, or in the Trash by the person's own delete. */
export function heldOutside(db: Database, node: string, id: string): boolean {
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) === undefined || sharedNodeOf(db, id) === node) return false
  return !inTrash(db, id) || !leadsTo(db, id, node)
}

/**
 * A line to a node of this person's own, just placed in a shared node's list, files that node in the Library, as a
 * second place made by hand does: its home is then never the place in the shared node (backlog #2392). Another shared
 * node has a home of its own, and a node this person doesn't have (`private_places`) has nothing to file: a row that
 * mentions it would have asked for its place in the Library.
 */
export function fileLines(ctx: Ctx, blocks: Iterable<string>): void {
  const held = statement(ctx.db, 'SELECT 1 FROM blocks WHERE id = ?')
  for (const id of blocks) if (held.get(id) !== undefined && sharedNodeOf(ctx.db, id) === null) reconcileLibraryFiling(ctx, id)
}

/**
 * Whether the index takes no place for `entry`, whose block it holds: a row of the node under the id of a block held
 * outside it, or a line to a block this person sent to the Trash, which stays there.
 */
export function refuses(db: Database, node: string, entry: DocumentEntry): boolean {
  return heldOutside(db, node, entry.b) && (entry.r !== 1 || inTrash(db, entry.b))
}
