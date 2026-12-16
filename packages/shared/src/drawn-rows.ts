import type { BlockWithPlacement } from './types/block.js'

/**
 * A row a day draws from no block, as its copy reads back once a `drawn` op
 * makes it at `at` (docs/plans/calendar-tags.md, part 3): the drawn row,
 * made then, with no row under it until the same edit makes one.
 */
export function drawnRowMade(row: BlockWithPlacement, at: number): BlockWithPlacement {
  return {
    ...row,
    block: { ...row.block, createdAt: at, updatedAt: at },
    placement: { ...row.placement, createdAt: at },
    ...(row.facts !== undefined ? { facts: { ...row.facts, children: 0, tasks: { done: 0, total: 0 } } } : {}),
  }
}
