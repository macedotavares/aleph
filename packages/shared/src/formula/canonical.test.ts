import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import { canonicalFormula, displayFormula, formulaOptionsFor } from './canonical.js'

const DOT = formulaOptionsFor('.')
const COMMA = formulaOptionsFor(',')

describe('canonicalFormula', () => {
  it('writes names in capitals and ; between arguments, the rest as typed', () => {
    expect(canonicalFormula('Total = sum(above, 2)', DOT)).toBe('Total = SUM(ABOVE; 2)')
    expect(canonicalFormula('=if(true;"sum, then";nope(1,2))', DOT)).toBe('=IF(TRUE;"sum, then";nope(1;2))')
  })

  it('leaves links, text and numbers alone', () => {
    const link = formatOrgLink('a', 'sum, children')
    expect(canonicalFormula(`=sum(${link}, 1.5)`, DOT)).toBe(`=SUM(${link}; 1.5)`)
    expect(canonicalFormula('=round(1,5;0)', COMMA)).toBe('=ROUND(1,5;0)')
  })

  it('leaves a text that does not lex, or holds no formula, as it is', () => {
    expect(canonicalFormula('=sum(1 # 2)', DOT)).toBe('=sum(1 # 2)')
    expect(canonicalFormula('just text, sum', DOT)).toBe('just text, sum')
  })
})

describe('displayFormula', () => {
  it('shows the workspace separator', () => {
    expect(displayFormula('=SUM(1;2)', DOT)).toBe('=SUM(1,2)')
    expect(displayFormula('=SUM(1;2)', COMMA)).toBe('=SUM(1;2)')
    expect(displayFormula('=SUM(1;2)', { decimalMark: '.', separator: ';' })).toBe('=SUM(1;2)')
  })
})

describe('formulaOptionsFor', () => {
  it('takes the separator the spreadsheets pair with the mark', () => {
    expect(DOT).toEqual({ decimalMark: '.', separator: ',' })
    expect(COMMA).toEqual({ decimalMark: ',', separator: ';' })
  })
})
