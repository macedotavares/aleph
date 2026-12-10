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

  // The link draws a day's year after its label (lib/day-years.ts): a label
  // naming it too showed it twice, "Friday, 3 January 2031 2031" (backlog #1514).
  it('write a date of another year without its year, and name the year in the menu', () => {
    const [row] = mentionRows([], '27 December 2012', new Date(2026, 11, 10))
    expect(row?.day).toEqual({ y: 2012, m: 12, d: 27 })
    expect(row?.label).toBe('Thursday, 27 December')
    expect(row?.shown).toBe('Thursday, 27 December 2012')
  })

  it('write and name a date of this year alike', () => {
    const [row] = mentionRows([], '25 December', new Date(new Date().getFullYear(), 0, 1))
    expect(row?.label).toMatch(/^\w+day, 25 December$/u)
    expect(row?.shown).toBe(row?.label)
  })
})
