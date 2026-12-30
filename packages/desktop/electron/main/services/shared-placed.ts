// Which of the nodes shared with this person their outline holds
// (docs/plans/network.md, rules 13, 14 and 17; docs/plans/network-1-people.md,
// section 5, approach A).
//
// A node someone else shared lands in the index under the Shared node, its
// home, and in no file: its rows are there so its page, its outline and its
// editor work as any node's do. It is placed once the outline holds it: by a
// place of its own, or inside another node the outline holds. The rule is one
// (`exceptTheirsHomeSql`, `../db/shared-rows.ts`): the Shared node gives such a node
// no place, so `liveAmong` answers whether the outline holds it, and with it
// search, the pickers, Related, the week's review and the search by meaning
// leave an unplaced node out.
//
// The readers that walk nothing ask here. The writer leaves an unplaced node
// out of the files and the phone's snapshot (`writtenPlace`,
// `../org-sync/home-place.ts`), the next open keeps its rows though no file
// writes them (`../org-file-state.ts`), and its manifest waits for its place
// (`../sharing/manifest.ts`). The workspace's document keeps no record of a
// shared node's blocks, placed or not (`../document/reader.ts`). References
// and every count of them leave out the rows of an unplaced node
// (`leftOutOfReferences`, `./references.ts`).

import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { sharedNodeOf, theirsBlocks, theirsNodes } from '../db/shared-rows.js'
import { liveAmong } from './library-filing.js'

const NONE: ReadonlySet<string> = new Set()
const NO_ROWS: ReadonlyMap<string, string> = new Map()

/**
 * The nodes shared with this person that their outline holds nowhere: none in
 * a workspace nobody shared a node with, at the cost of one statement.
 */
export function unplacedNodes(db: Database): ReadonlySet<string> {
  return unplacedAmong(db, theirsNodes(db))
}

/** Those of `theirs`, nodes someone else shared, that the person's outline holds nowhere (`liveAmong`). */
export function unplacedAmong(db: Database, theirs: readonly string[]): ReadonlySet<string> {
  if (theirs.length === 0) return NONE
  const placed = liveAmong(db, theirs)
  return new Set(theirs.filter((id) => !placed.has(id)))
}

/**
 * The blocks of the nodes `unplaced` names: each node and each of its rows, which the writer leaves out of the files and
 * the Graph leaves out with them (docs/plans/network-1-people.md, 1b.3). None, and no statement, where no node is unplaced.
 */
export function unplacedBlocks(db: Database, unplaced: ReadonlySet<string> = unplacedNodes(db)): ReadonlySet<string> {
  return unplaced.size === 0 ? NONE : new Set(unplacedRows(db, unplaced).keys())
}

/** Each block of the nodes `unplaced` names, with its node. */
export function unplacedRows(db: Database, unplaced: ReadonlySet<string> = unplacedNodes(db)): ReadonlyMap<string, string> {
  if (unplaced.size === 0) return NO_ROWS
  return new Map([...theirsBlocks(db)].filter(([, node]) => unplaced.has(node)))
}

/**
 * A column, or a condition, that a read of References adds to a statement it runs anyway: whether anything stands under
 * the Shared node, the home of every node someone else shared. It is false in a workspace that shares nothing, which
 * then runs no statement more for its References. It names no shared table, so such a read asks them nothing. Every
 * position is above the empty text, so the bound leaves no row out. It is there because this asks for one row, and
 * `statement-scans.test.ts` takes a seek by the parent alone for a walk of the whole list.
 */
export const UNDER_SHARED_SQL = `EXISTS (SELECT 1 FROM placements WHERE parent_id = '${SHARED_BLOCK_ID}' AND position > '')`

/**
 * Whether the References of `target` leave the row `row` out, `rows` being the blocks of the unplaced nodes
 * (`unplacedRows`). A node's own rows are left in, so that its page reads as any page does.
 */
export const leavesOut = (rows: ReadonlyMap<string, string>, row: string, target: string): boolean => {
  const node = rows.get(row)
  return node !== undefined && rows.get(target) !== node
}

/**
 * The rows that References neither list nor count for `target`: the blocks of the unplaced nodes, but those of the
 * target's own node. None, and no statement, where `underShared`, which the caller read with `UNDER_SHARED_SQL`, is false.
 */
export function leftOutOfReferences(db: Database, underShared: unknown, target: string): ReadonlySet<string> {
  if (!underShared) return NONE
  const rows = unplacedRows(db)
  return rows.size === 0 ? NONE : new Set([...rows.keys()].filter((row) => leavesOut(rows, row, target)))
}

/**
 * Whether a block is kept by an unplaced node: one of its blocks, or the
 * Shared node while it is the home of one. No file writes such a block, and
 * the index keeps it all the same.
 */
export function keptUnplaced(db: Database): (id: string) => boolean {
  const unplaced = unplacedNodes(db)
  if (unplaced.size === 0) return () => false
  return (id) => id === SHARED_BLOCK_ID || unplaced.has(sharedNodeOf(db, id) ?? '')
}
