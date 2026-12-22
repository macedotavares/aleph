import { describe, expect, it } from 'vitest'
import { ERRORS, fail, num } from './values.js'
import { formulaRowShown, titleRowBuilds } from './row-shown.js'

const NNBSP = '\u202F'
const DOT = { decimalMark: '.' as const, separator: ',' as const }
const COMMA = { decimalMark: ',' as const, separator: ';' as const }

describe('formulaRowShown', () => {
  it('names a named formula by its name as plain text, and an unnamed one by none', () => {
    expect(formulaRowShown('Rent =800', num(800), DOT)).toEqual({ name: 'Rent', shown: { text: '800' } })
    expect(formulaRowShown('Yearly =[[id:f2000000-0000-4000-a000-000000000001][Monthly]]*12', num(11580), DOT)).toEqual({
      name: 'Yearly',
      shown: { text: `11${NNBSP}580` },
    })
    expect(formulaRowShown('=SUM(ABOVE)', num(43.55), COMMA)).toEqual({ name: null, shown: { text: '43,55' } })
  })

  it('gives an error its token and its words, naming the word a formula doesn’t know in the marks shown', () => {
    expect(formulaRowShown('=1/0', fail('#DIV/0!', 'division-by-zero'), DOT).shown).toEqual({
      text: '#DIV/0!',
      error: { code: '#DIV/0!', words: 'This formula divides by zero.' },
    })
    expect(formulaRowShown('Total =TAXX*2', fail('#NAME?', 'unknown-name'), DOT)).toEqual({
      name: 'Total',
      shown: { text: '#NAME?', error: { code: '#NAME?', words: 'TAXX isn’t a function or a word formulas know.' } },
    })
  })
})

describe('titleRowBuilds (#1748)', () => {
  it('holds for a tag’s text formula that reads its row alone, half typed or whole', () => {
    expect(titleRowBuilds('=THIS', ERRORS.title)).toBe(true)
    expect(titleRowBuilds('="Meet: " & THIS', ERRORS.title)).toBe(true)
    expect(titleRowBuilds('=TEXTJOIN(', ERRORS.title)).toBe(true)
  })

  it('fails for one that reads beyond its row, by the parse or by the keeper, and for any other value', () => {
    expect(titleRowBuilds('=THIS & COUNTA(REFS(THIS))', ERRORS.title)).toBe(false)
    expect(titleRowBuilds('=THIS', { ...ERRORS.title, read: { kind: 'set-by', by: 'formula' } })).toBe(false)
    expect(titleRowBuilds('=THIS', ERRORS.perNode)).toBe(false)
    expect(titleRowBuilds('=1', num(1))).toBe(false)
  })
})
