// What a row of the formula picker shows at its end (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5): every number at the
// workspace's marks, a list's count grouped as a formula's result is. Every
// example is invented.

import { describe, expect, it } from 'vitest'
import type { FormulaCandidate, FormulaOptions } from '@aleph/shared'
import { linkValueText, pickerRowValue } from './formula-picker-values.js'

const POINT: FormulaOptions = { decimalMark: '.', separator: ',' }
const COMMA: FormulaOptions = { decimalMark: ',', separator: ';' }
/** A narrow no-break space, the thousands' mark of a formula's result. */
const GROUP = '\u202F'

type Row = Parameters<typeof pickerRowValue>[0]

/** A node's row: its candidate with no path and no tags. */
function nodeRow(key: string, candidate: Pick<FormulaCandidate, 'id' | 'label' | 'as'> & Partial<FormulaCandidate>): Row {
  return { kind: 'node', key, candidate: { ancestors: [], tags: [], ...candidate } }
}

const list = (rows: number) => nodeRow('n:sum:g', { id: 'g', label: 'Groceries', as: 'sum', rows })

describe('a row’s value at the workspace’s marks', () => {
  it('writes a long list’s count and its sum in a comma workspace’s marks', () => {
    const sum = { value: { kind: 'number', value: 43.55 } } as const
    expect(pickerRowValue(list(1200), sum, COMMA).text).toBe(`1${GROUP}200 nodes · 43,55`)
    expect(pickerRowValue(list(1200), undefined, COMMA).text).toBe(`1${GROUP}200 nodes`)
  })

  it('groups the count as the sum beside it is, in a point workspace too', () => {
    const sum = { value: { kind: 'number', value: 1234.5 } } as const
    expect(pickerRowValue(list(1200), sum, POINT).text).toBe(`1${GROUP}200 nodes · 1${GROUP}234.5`)
    expect(pickerRowValue(list(3), undefined, POINT).text).toBe('3 nodes')
    expect(pickerRowValue(list(1), undefined, POINT).text).toBe('1 node')
  })

  it('shows a node’s value in the workspace’s mark, and a pending one as … named for a screen reader', () => {
    const value = (v: NonNullable<FormulaCandidate['value']>) => nodeRow('n:link:a', { id: 'a', label: 'Rent', as: 'link', value: v })
    expect(pickerRowValue(value({ value: { kind: 'number', value: 12.4 } }), undefined, COMMA)).toEqual({ text: '12,4' })
    expect(pickerRowValue(value({ pending: true }), undefined, COMMA)).toEqual({ text: '…', name: 'Calculating…' })
  })

  it('shows no count for a list too long to sum here, and none for a function', () => {
    expect(pickerRowValue(list(6000), { tooLong: true }, COMMA).text).toBe(`6${GROUP}000 nodes`)
    expect(pickerRowValue({ kind: 'function', key: 'f:SUM', name: 'SUM', signature: 'SUM(number; …)', description: '' }, undefined, COMMA)).toEqual({})
  })
})

describe('a link’s value after it in a formula being edited (backlog #1508)', () => {
  it('is left out where it repeats the link’s label, as a node with rows reads as its own text', () => {
    expect(linkValueText({ value: { kind: 'text', value: 'Groceries' } }, 'Groceries', POINT)).toBeNull()
    expect(linkValueText({ value: { kind: 'text', value: 'Groceries' } }, 'Groceries\u200B', POINT)).toBeNull()
    expect(linkValueText({ value: { kind: 'empty' } }, 'Spare', POINT)).toBeNull()
  })

  it('shows a value that says more than the label, in the workspace’s mark, and … while pending', () => {
    expect(linkValueText({ value: { kind: 'number', value: 8.15 } }, '8.15', COMMA)).toBe('8,15')
    expect(linkValueText({ value: { kind: 'number', value: 800 } }, 'Rent', POINT)).toBe('800')
    expect(linkValueText({ pending: true }, 'Rent', POINT)).toBe('…')
    expect(linkValueText(undefined, 'Rent', POINT)).toBeNull()
  })
})
