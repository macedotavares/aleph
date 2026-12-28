// The Notebook is called Notebook wherever a read lists it, "Cloned in"
// included, in a workspace whose file still heads it Home, and the file keeps
// its heading (backlog #2168).

import { expect, it } from 'vitest'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/shared'
import { serializeWorkspace } from '../org-sync/sync.js'
import { withIndex } from '../../../test-support/with-index.js'
import { getBlock } from './block-reads.js'
import { createPlacement } from './placement-edits.js'
import { getBlockReferences } from './references.js'

const PAGE = 'f2168000-0000-4000-a000-000000000001'
const LIST = 'f2168000-0000-4000-a000-000000000002'

const h = (level: number, title: string, at: string) => `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${at}\n:CREATED: [2026-10-01 Thu 12:00]\n:END:\n`

const SOURCE = h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Atlas', PAGE) + h(2, 'Library', LIBRARY_BLOCK_ID) + h(3, 'Reading list', LIST)

it('names the Notebook in a workspace headed Home', () => {
  const file = withIndex(SOURCE, (ctx) => {
    createPlacement(ctx, PAGE, LIST, 'a0')
    const names = getBlockReferences(ctx, PAGE, 50, 0, 50, 0, 50, 0, LIST).clonedIn.map((c) => c.parent.block.content)
    expect(names).toEqual(['Notebook'])
    expect(getBlock(ctx, HOME_BLOCK_ID).content).toBe('Notebook')
    return serializeWorkspace(ctx.db)
  })
  expect(file).toMatch(/^\*\* Home$/mu)
})
