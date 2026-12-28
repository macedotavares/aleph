// Which nodes can take a property from a selection (backlog #2143): a node the
// user writes can, a day among them; what holds or describes other things can't.

import { describe, expect, it } from 'vitest'
import { DAYS_BLOCK_ID, FIELDS_KIND, TAGS_BLOCK_ID, dayBlockId, monthBlockId, present, yearBlockId } from '@aleph/shared'
import { HOME, PROPS, SOURCE, STATUS, TASK } from '../../../test-support/writer-workspace.js'
import { withIndex } from '../../../test-support/with-index.js'
import { createBlock } from './block-edits.js'
import { getOrCreateDate } from './calendar-dates.js'
import { createPlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { propertyTakers } from './property-takers.js'
import { setBlockKind } from './search.js'
import { trashBlock } from './trash.js'
import type { Ctx } from './context.js'

const row = (ctx: Ctx, text: string) => createBlock(ctx, text, null, HOME, positionAfterLast(ctx.db, HOME)).block.id

describe('who can take a property', () => {
  it('takes a day, a plain row, a search node and a clone; leaves out a year, a month, a tag, a definition, a container and an anchor', () => {
    withIndex(SOURCE, (ctx) => {
      getOrCreateDate(ctx, 2026, 3, 18)
      const day = dayBlockId(2026, 3, 18)
      const plain = row(ctx, 'Lentil soup')
      const search = row(ctx, 'Soups')
      setBlockKind(ctx, search, 'search')
      const clone = row(ctx, 'Flatbread')
      createPlacement(ctx, clone, plain, positionAfterLast(ctx.db, plain))
      const gone = row(ctx, 'Stale loaf')
      trashBlock(ctx, gone)
      const container = present(ctx.db.prepare('SELECT id FROM blocks WHERE kind = ?').pluck().get(FIELDS_KIND) as string | undefined)

      const takes = [day, plain, search, clone]
      const leaves = [yearBlockId(2026), monthBlockId(2026, 3), TASK, STATUS, container, HOME, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPS, gone, 'no-such-node']
      expect([...propertyTakers(ctx, [...leaves, ...takes, plain])]).toEqual(takes)
    })
  })
})
