// Which of a node's places is its home: where its heading is written, every
// other place a link line.

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'
import { unplacedNodes } from '../services/shared-placed.js'

/**
 * The home among `parents`, the parents a node is reached under (one at
 * least), in the order its places were made. The Shared node's wins over every other: a
 * node shared with other people has its home there, in a file of its own,
 * and each place it has in the outline is a link line
 * (docs/plans/shared-node.md, D8). Then the Library's, where a clone or
 * a tagged node is filed. Then the first place that is no pin; a node placed
 * in Favorites alone has its home there.
 */
export function homeAmong(parents: readonly string[]): string {
  if (parents.includes(SHARED_BLOCK_ID)) return SHARED_BLOCK_ID
  if (parents.includes(LIBRARY_BLOCK_ID)) return LIBRARY_BLOCK_ID
  return parents.find((parent) => parent !== FAVORITES_BLOCK_ID) ?? present(parents[0])
}

/** A place as the index holds it: a block under a parent. */
interface PlaceRow {
  parent_id: string
  block_id: string
}

/**
 * Whether the writer takes a place, asked of each place the index holds. It
 * takes every place but one: the Shared node's place of a node someone else
 * shared that the outline holds nowhere, which has no home in the files until
 * this person places it (`../services/shared-placed.ts`). The Shared node's
 * list without it reaches none of the node's rows, so no file holds them. The
 * unplaced nodes are read at the first place under the Shared node: a
 * workspace that shares nothing reads none.
 */
export function writtenPlace(db: Database): (place: PlaceRow) => boolean {
  let unplaced: ReadonlySet<string> | null = null
  return (place) => place.parent_id !== SHARED_BLOCK_ID || !(unplaced ??= unplacedNodes(db)).has(place.block_id)
}
