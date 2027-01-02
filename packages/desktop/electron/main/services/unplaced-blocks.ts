// The blocks a search never looks through: those of the nodes someone else shared that the person's outline holds
// nowhere (macedotavares/aleph-backlog#2444). `liveAmong` leaves them out of every result, and it is asked of the rows
// a run fetched. Such a node arrives as the newest edits there are, so each fetch came back holding nothing but its
// rows and the run asked again for more, while a kept window filled with them. A run now leaves them out itself.
//
// A row of such a node can stand in the person's outline by a place of its own, and holds the rows under it there.
// Those are left in, and `liveAmong` still says whether the outline reaches them. So what is left out is only ever a
// block the outline can't hold.

import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { sharedNodeOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { liveAmong } from './library-filing.js'
import { unplacedBlocks, unplacedNodes } from './shared-placed.js'

const NONE: ReadonlySet<string> = new Set()

/**
 * Of the blocks bound first (`theirs`, a JSON array), those with a place or a holder outside them, the Shared node
 * aside, and the blocks of theirs under each. The nodes bound second are left out of the first two: the outline is known
 * not to hold them, whatever places they have, such as one under a row in the Trash.
 */
const WITH_A_PLACE_APART = `
  WITH RECURSIVE theirs(id) AS MATERIALIZED (SELECT value FROM json_each(?)),
  nodes(id) AS MATERIALIZED (SELECT value FROM json_each(?)),
  apart(id) AS (
    SELECT p.block_id FROM theirs t CROSS JOIN placements p ON p.block_id = t.id
     WHERE p.parent_id IS NOT '${SHARED_BLOCK_ID}' AND p.parent_id NOT IN (SELECT id FROM theirs)
       AND t.id NOT IN (SELECT id FROM nodes)
    UNION
    SELECT v.ref_block_id FROM theirs t CROSS JOIN block_property_values v ON v.ref_block_id = t.id
      JOIN block_properties bp ON bp.id = v.property_id
     WHERE bp.block_id NOT IN (SELECT id FROM theirs) AND t.id NOT IN (SELECT id FROM nodes)
    UNION
    SELECT p.block_id FROM apart a CROSS JOIN placements p ON p.parent_id = a.id
     WHERE p.block_id IN (SELECT id FROM theirs)
    UNION
    SELECT v.ref_block_id FROM apart a CROSS JOIN block_properties bp ON bp.block_id = a.id
      JOIN block_property_values v ON v.property_id = bp.id
     WHERE v.ref_block_id IN (SELECT id FROM theirs)
  ) SELECT id FROM apart`

/** The blocks the outline can't hold, being of a node it holds nowhere. None, at one read, where nobody shared a node with the person. */
export function outOfReach(db: Database, unplaced: ReadonlySet<string> = unplacedNodes(db)): ReadonlySet<string> {
  const theirs = unplacedBlocks(db, unplaced)
  if (theirs.size === 0) return NONE
  const apart = statement(db, WITH_A_PLACE_APART, { pluck: true }).all(JSON.stringify([...theirs]), JSON.stringify([...unplaced])) as string[]
  if (apart.length === 0) return theirs
  const out = new Set(theirs)
  for (const id of apart) out.delete(id)
  return out
}

/**
 * What the runs behind the kept results left out, followed from write to write. Placing such a node brings every row of
 * it into reach, and no change set names them all, so the kept results are run again then. Any other write inside one
 * is re-tested as any write is.
 */
export class ReachWatch {
  private unplaced: ReadonlySet<string> = NONE
  private left: ReadonlySet<string> | null = null

  /** Before a run: what it is about to leave out. */
  start(db: Database): void {
    if (this.left === null) this.read(db, unplacedNodes(db))
  }

  forget(): void {
    this.left = null
  }

  /** Whether a write that gave or took the places of `places` brought a block left out into the outline's reach. */
  moved(db: Database, places: readonly string[]): boolean {
    const before = this.left
    if (before === null) return false
    const unplaced = unplacedNodes(db)
    const same = unplaced.size === this.unplaced.size && [...unplaced].every((id) => this.unplaced.has(id))
    if (same && (unplaced.size === 0 || !places.some((id) => before.has(id) || unplaced.has(sharedNodeOf(db, id) ?? '')))) return false
    const now = this.read(db, unplaced)
    return (
      liveAmong(
        db,
        [...before].filter((id) => !now.has(id)),
      ).size > 0
    )
  }

  private read(db: Database, unplaced: ReadonlySet<string>): ReadonlySet<string> {
    this.unplaced = unplaced
    return (this.left = outOfReach(db, unplaced))
  }
}
