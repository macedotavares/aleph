// Favorites, the sidebar's pins: a node pinned, then unpinned, leaves
// Favorites without it, and its other places as they were
// (docs/plans/split-placements.md, Gaps to fill first).

import { describe, expect, it } from 'vitest'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID } from '@aleph/shared'
import { createBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { getPinnedBlocks, pinBlock, unpinBlock } from './placements.js'
import { withIndex } from '../../../test-support/with-index.js'

/** A node's places outside Favorites, as parent and position. */
function otherPlaces(ctx: Ctx, blockId: string): Array<{ parent_id: string; position: string }> {
  return ctx.db
    .prepare('SELECT parent_id, position FROM placements WHERE block_id = ? AND parent_id != ? ORDER BY parent_id, position')
    .all(blockId, FAVORITES_BLOCK_ID) as Array<{ parent_id: string; position: string }>
}

const pinned = (ctx: Ctx): string[] => getPinnedBlocks(ctx).map((row) => row.block.id)

describe('unpinBlock', () => {
  it('takes the node out of Favorites and leaves its other places as they were', () => {
    withIndex(null, (ctx) => {
      const groceries = createBlock(ctx, 'Groceries', null, HOME_BLOCK_ID, 'a0').block.id
      const trip = createBlock(ctx, 'Trip to the coast', null, HOME_BLOCK_ID, 'a1').block.id
      const before = otherPlaces(ctx, groceries)
      pinBlock(ctx, groceries)
      pinBlock(ctx, trip)
      expect(pinned(ctx)).toEqual([groceries, trip])

      let saves = 0
      unpinBlock({ ...ctx, requestOrgSync: () => saves++ }, groceries)

      expect(pinned(ctx)).toEqual([trip])
      expect(otherPlaces(ctx, groceries)).toEqual(before)
      expect(saves).toBe(1)
    })
  })
})
