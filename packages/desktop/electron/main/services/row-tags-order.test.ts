// A row reads its tags in name order wherever the read comes from: its parent's children, a pinned row, a search's
// result and the block's own tags (#1719). A bare GROUP_CONCAT left the order to the plan, which walked the table
// in the order the tags were added.

import { describe, expect, it } from 'vitest'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { createBlock } from './block-edits.js'
import { getChildren } from './child-rows.js'
import { completeRows } from './complete-rows.js'
import { getPinnedBlocks, pinBlock } from './favorites.js'
import { addTag } from './tag-edits.js'
import { getBlockTags } from './tag-blocks.js'
import { withIndex } from '../../../test-support/with-index.js'

describe('the tags of a row', () => {
  it('come in name order from every read, whatever order they were added in', () => {
    withIndex(null, (ctx) => {
      const row = createBlock(ctx, 'Weekly sales', null, HOME_BLOCK_ID, 'a0')
      for (const tag of ['meeting', 'project', 'important', 'review']) addTag(ctx, row.block.id, tag)
      const byName = ['important', 'meeting', 'project', 'review']

      expect(getBlockTags(ctx, row.block.id).map((t) => t.tag)).toEqual(byName)
      expect(getChildren(ctx, HOME_BLOCK_ID).find((r) => r.block.id === row.block.id)?.tags).toEqual(byName)
      pinBlock(ctx, row.block.id)
      expect(getPinnedBlocks(ctx).find((r) => r.block.id === row.block.id)?.tags).toEqual(byName)
      const [whole] = completeRows(
        ctx,
        getChildren(ctx, HOME_BLOCK_ID).filter((r) => r.block.id === row.block.id),
      )
      expect(whole?.tags).toEqual(byName)
    })
  })
})
