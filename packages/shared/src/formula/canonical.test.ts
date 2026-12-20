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

  it('leaves links and text alone', () => {
    const link = formatOrgLink('a', 'sum, children')
    expect(canonicalFormula(`=sum(${link}, 1.5)`, DOT)).toBe(`=SUM(${link}; 1.5)`)
    expect(canonicalFormula('=if(true;"1,5";0)', COMMA)).toBe('=IF(TRUE;"1,5";0)')
  })

  it('writes numbers with a point, whatever the mark they were typed with (FX2, question 2)', () => {
    expect(canonicalFormula('=round(1,5;0)', COMMA)).toBe('=ROUND(1.5;0)')
    expect(canonicalFormula('=,5+1,25E3', COMMA)).toBe('=.5+1.25E3')
    expect(canonicalFormula('=round(1.5, 0)', DOT)).toBe('=ROUND(1.5; 0)')
  })

  it('writes PARENT and ANCESTOR in capitals, the tag’s link as typed (#1576)', () => {
    const meeting = formatOrgLink('m1', 'meeting')
    expect(canonicalFormula('=parent[@Unit price]*2', DOT)).toBe('=PARENT[@Unit price]*2')
    expect(canonicalFormula(`=ancestor(${meeting})[@Date]+7`, DOT)).toBe(`=ANCESTOR(${meeting})[@Date]+7`)
    expect(canonicalFormula('=Ancestor(2)', DOT)).toBe('=ANCESTOR(2)')
  })

  it('writes LET and the list functions in capitals, a name LET binds as typed (FX6)', () => {
    expect(canonicalFormula('=let(Rows; children; filter(Rows; rows > 2,5))', COMMA)).toBe('=LET(Rows; CHILDREN; FILTER(Rows; rows > 2.5))')
    expect(canonicalFormula('=let(r, children, sortby(unique(r), r, -1))', DOT)).toBe('=LET(r; CHILDREN; SORTBY(UNIQUE(r); r; -1))')
    expect(canonicalFormula('=sort(above; 1; -1)[Unit price]', DOT)).toBe('=SORT(ABOVE; 1; -1)[Unit price]')
    expect(displayFormula('=LET(r; CHILDREN; SORT(r; 1; -1.5))', COMMA)).toBe('=LET(r; CHILDREN; SORT(r; 1; -1,5))')
  })

  it('writes the graph functions and the two words in capitals, a property’s name as typed (FX6)', () => {
    const hours = formatOrgLink('h1', 'Hours')
    expect(canonicalFormula(`=count(refs(this, [${hours}]))`, DOT)).toBe(`=COUNT(REFS(THIS; [${hours}]))`)
    expect(canonicalFormula('=sum(siblings[Unit price]) + count(ancestors)', DOT)).toBe('=SUM(SIBLINGS[Unit price]) + COUNT(ANCESTORS)')
    expect(canonicalFormula('=links(parent) & places(this) & descendants(ancestor(2))', DOT)).toBe('=LINKS(PARENT) & PLACES(THIS) & DESCENDANTS(ANCESTOR(2))')
    expect(displayFormula('=REFS(THIS; [Attendees])', COMMA)).toBe('=REFS(THIS; [Attendees])')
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

  it("reads the file's form and shows the workspace's decimal mark", () => {
    expect(displayFormula('=ROUND(1.5;0)', COMMA)).toBe('=ROUND(1,5;0)')
    expect(displayFormula('=ROUND(1.5;0)', DOT)).toBe('=ROUND(1.5,0)')
    expect(displayFormula('=IF(TRUE;"1.5";0)', COMMA)).toBe('=IF(TRUE;"1.5";0)')
  })
})

describe('formulaOptionsFor', () => {
  it('takes the separator the spreadsheets pair with the mark', () => {
    expect(DOT).toEqual({ decimalMark: '.', separator: ',' })
    expect(COMMA).toEqual({ decimalMark: ',', separator: ';' })
  })
})
