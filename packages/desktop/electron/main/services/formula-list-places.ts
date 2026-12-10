// A long list's rows a change set names, placed alone in the list the
// formulas' keeper keeps (FX2, docs/plans/fx2-formula-rows.md 2.4): moved
// here from `formula-kept.ts` (FX4 step 5) with no change. A tag's list is
// placed by its rowids instead (`formula-tag-lists.ts`).

import type { Database } from 'better-sqlite3'
import type { KeptList, PlacedRow, RowHash } from './formula-columns.js'
import { placeOfRowid, readNamedRows, readPlacementsByRowid } from './formula-world.js'

/** Where a row at `position` and `rowid` goes among the rows kept: the index of the first kept row after it. */
function slotOf(db: Database, list: KeptList, keep: readonly number[], position: string, rowid: number): number {
  let lo = 0
  let hi = keep.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const theirRowid = list.rowids[keep[mid] ?? 0] ?? 0
    const theirs = placeOfRowid(db, theirRowid) ?? ''
    if (theirs < position || (theirs === position && theirRowid < rowid)) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * A long list's rows a change set names, placed alone: each one's rows
 * taken out, and its live rows under the list read and put back by a
 * binary search on their place, the other rows' places read by rowid.
 */
export function placeNamed(db: Database, list: KeptList, named: readonly string[], mark: '.' | ',', hash: RowHash): void {
  const names = new Set(named)
  // The rows the names' hashes find, confirmed by their placements: gone, moved out, or one of the names.
  const maybe = [...new Set(named.flatMap((id) => list.rowsHashed(hash(id))))]
  const placements = readPlacementsByRowid(
    db,
    maybe.map((i) => list.rowids[i] ?? 0),
  )
  const gone = new Set(
    maybe.filter((i) => {
      const p = placements.get(list.rowids[i] ?? 0)
      return p?.parent !== list.node || names.has(p.block)
    }),
  )
  const { columns: joined, positions } = readNamedRows(db, list.node, [...names], mark, hash)
  const keep: number[] = []
  for (let i = 0; i < list.length; i++) if (!gone.has(i)) keep.push(i)
  const placed: PlacedRow[] = []
  for (let j = 0; j < joined.rowids.length; j++) {
    placed.push({ at: slotOf(db, list, keep, positions[j] ?? '', joined.rowids[j] ?? 0), from: joined, j })
  }
  list.splice(gone, placed)
}
