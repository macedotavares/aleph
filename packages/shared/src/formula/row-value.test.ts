import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import { rowValue } from './row-value.js'

describe('rowValue', () => {
  it('reads a number by the workspace mark, grouped or not', () => {
    expect(rowValue('800', '.')).toEqual({ kind: 'number', value: 800 })
    expect(rowValue(' 12.40 ', '.')).toEqual({ kind: 'number', value: 12.4 })
    expect(rowValue('1.234,50', ',')).toEqual({ kind: 'number', value: 1234.5 })
    expect(rowValue('12,40', '.')).toEqual({ kind: 'text', value: '12,40' })
  })

  it('reads TRUE and FALSE in any case as booleans', () => {
    expect(rowValue('true', '.')).toEqual({ kind: 'boolean', value: true })
    expect(rowValue('False', '.')).toEqual({ kind: 'boolean', value: false })
    expect(rowValue('truthy', '.')).toEqual({ kind: 'text', value: 'truthy' })
  })

  it('reads an active stamp as its date, a range as its start', () => {
    expect(rowValue('<2026-12-02 Wed>', '.')).toEqual({ kind: 'date', day: '2026-12-02' })
    expect(rowValue('<2026-12-02 Wed 14:30>', '.')).toEqual({ kind: 'date', day: '2026-12-02', minutes: 870 })
    expect(rowValue('<2026-12-02 Wed>--<2026-12-04 Fri>', '.')).toEqual({ kind: 'date', day: '2026-12-02' })
    expect(rowValue('[2026-12-02 Wed]', '.')).toEqual({ kind: 'text', value: '[2026-12-02 Wed]' })
  })

  it('reads a calendar day as its date, whatever its text', () => {
    expect(rowValue('Wednesday, 2 December', '.', '2026-12-02')).toEqual({ kind: 'date', day: '2026-12-02' })
  })

  it('reads no text as empty', () => {
    expect(rowValue('', '.')).toEqual({ kind: 'empty' })
    expect(rowValue('  ', '.')).toEqual({ kind: 'empty' })
  })

  it('reads anything else as its text as shown, links as their labels, markup gone', () => {
    expect(rowValue(`Paid by ${formatOrgLink('p', 'Ana')}`, '.')).toEqual({ kind: 'text', value: 'Paid by Ana' })
    expect(rowValue('*Due* soon', '.')).toEqual({ kind: 'text', value: 'Due soon' })
    expect(rowValue('*12*', '.')).toEqual({ kind: 'number', value: 12 })
  })
})
