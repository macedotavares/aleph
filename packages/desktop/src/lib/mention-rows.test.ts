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

  // The typed form of another person's node (docs/plans/n5-remote-nodes.md, 4.1).
  const ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'

  it('put the typed form’s row first while reading is on, its label made from what was typed', () => {
    const [row, next] = mentionRows([blockRow('c', { content: 'Groceries' })], `ana@pub.example.org/${ID}`, new Date(2026, 11, 27), true)
    expect(row?.remote).toEqual({ domain: 'pub.example.org', handle: 'ana', id: ID })
    expect(row?.result).toBeNull()
    expect(row?.label).toBe('@ana’s node at pub.example.org')
    expect(next?.label).toBe('Groceries')
  })

  it('give the typed form no row while reading is off', () => {
    const rows = mentionRows([], `ana@pub.example.org/${ID}`, new Date(2026, 11, 27))
    expect(rows.some((r) => r.remote !== undefined)).toBe(false)
  })

  it('give no row to a query that is not the whole typed form', () => {
    for (const query of ['ana@pub.example.org', `ana@pub.example.org/${ID} and more`, `Ana Lima@pub.example.org/${ID}`, 'ana']) {
      expect(mentionRows([], query, new Date(2026, 11, 27), true).some((r) => r.remote !== undefined)).toBe(false)
    }
  })
})
