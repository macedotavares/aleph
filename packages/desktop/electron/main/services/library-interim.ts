// A Library entry filed in the interim (backlog #2120, docs/plans/value-moved-in-halves.md): a take from another
// computer left a block standing nowhere, and the computer that writes the files filed it in the Library while the
// place it moved to was on its way (#1875, #2100). A row's entry goes once its place comes, by the filing rule
// (`reconcileOne` in library-filing.ts). A value taken out of one row's field before the field that holds it now
// arrived has its entry go here, once a live field holds it. Which entries were filed in the interim is the document's
// to know (`document/unplaced.ts`).

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { liveAmong, reconcileLibraryFilingOf, removeLibraryPlacement } from './library-filing.js'
import { fieldHolders } from './node-places.js'

const ALONE_SQL = `SELECT b.id FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?))
    AND EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id = '${LIBRARY_BLOCK_ID}')
    AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id != '${LIBRARY_BLOCK_ID}')
    AND b.id NOT IN (SELECT block_id FROM trash)
    AND NOT EXISTS (SELECT 1 FROM block_tags t WHERE t.block_id = b.id AND t.implied = 0)
  ORDER BY b.rowid`

/** Of `ids`, those whose one place is the Library: filed there alone, out of the Trash, with no tag of their own. */
export function filedAlone(db: Database, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return statement(db, ALONE_SQL, { pluck: true }).all(JSON.stringify(ids)) as string[]
}

/**
 * Of `ids`, the interim entries that still stand. Each one a live field holds now leaves the Library, and the filing
 * rule runs over it, which files again a node whose every holder stands under it (#1993). One with a place outside the
 * Library, a tag, a Trash row or no row at all stands no more either: the rule keeps its entry, or it has none.
 */
export function unfileInterim(db: Database, ids: readonly string[]): string[] {
  const alone = filedAlone(db, ids)
  const held = alone.filter((id) => liveAmong(db, fieldHolders(db, id)).size > 0)
  for (const id of held) removeLibraryPlacement(db, id)
  if (held.length > 0) reconcileLibraryFilingOf({ db, requestOrgSync: () => {} }, held)
  return alone.filter((id) => !held.includes(id))
}
