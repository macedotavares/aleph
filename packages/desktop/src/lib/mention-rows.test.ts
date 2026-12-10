// The @ menu's rows (`mention-rows.ts`): each result labelled as every
// surface labels a node (`labelOf`). Every example is invented.

import { describe, expect, it } from 'vitest'
import { FORMULA_KIND, type BlockWithPlacement } from '@aleph/shared'
import { blockRow } from '../../test-support/block-rows.js'
import { mentionRows } from './mention-rows.js'

function formula(id: string, content: string): BlockWithPlacement {
  const row = blockRow(id, { content })
  return { ...row, block: { ...row.block, kind: FORMULA_KIND } }
}

describe('the @ menu’s rows', () => {
  it('label a formula by its name, or by its text after the = when it has none (backlog #1509)', () => {
    const rows = mentionRows([formula('a', 'Rent =800'), formula('b', '=SUM(12;12)'), blockRow('c', { content: 'Groceries' })])
    expect(rows.map((r) => r.label)).toEqual(['Rent', 'SUM(12;12)', 'Groceries'])
  })
})
