import { describe, expect, it } from 'vitest'
import type { FormulaWhy } from '../types/formula.js'
import { formulaOptionsFor } from './canonical.js'
import { parseFormula } from './parse.js'
import { fail } from './values.js'
import { errorDetail, formulaErrorWords } from './words.js'

const DOT = formulaOptionsFor('.')

const WHYS: Array<[FormulaWhy, Parameters<typeof fail>[0]]> = [
  ['parse', '#ERROR!'],
  ['arguments', '#ERROR!'],
  ['unknown-name', '#NAME?'],
  ['not-a-number', '#VALUE!'],
  ['list-as-value', '#VALUE!'],
  ['wrong-type', '#VALUE!'],
  ['not-a-block', '#VALUE!'],
  ['trashed', '#REF!'],
  ['cycle', '#REF!'],
  ['division-by-zero', '#DIV/0!'],
  ['out-of-range', '#NUM!'],
  ['lists-differ', '#VALUE!'],
]

function detailOf(text: string) {
  return errorDetail(text, parseFormula(text, DOT))
}

describe('formulaErrorWords', () => {
  it.each(WHYS)('has words for %s', (why, code) => {
    const words = formulaErrorWords(fail(code, why), { word: 'FOO', rest: 'x +' })
    expect(words.length).toBeGreaterThan(8)
  })

  it('has no banned word and no antithesis', () => {
    const banned = /\b(genuinely|honestly|truly|frankly|really|actually)\b|rather than|instead of|, not |not .* but /iu
    for (const [why, code] of WHYS) expect(formulaErrorWords(fail(code, why), { word: 'FOO', rest: 'x' })).not.toMatch(banned)
  })

  it('says nothing after the = sign', () => {
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('='))).toBe('Type a formula after the = sign.')
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('Rent = '))).toBe('Type a formula after the = sign.')
  })

  it('says a missing = sign', () => {
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('Rent 800'))).toBe('Type = before the formula.')
  })

  it('quotes the text from where parsing stopped, 12 characters at most', () => {
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('=1 + * 2'))).toBe('This formula can’t be read from “* 2”.')
    const long = formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('=1 2 3 4 5 6 7 8 9 10 11'))
    expect(long).toBe('This formula can’t be read from “2 3 4 5 6 7 …”.')
  })

  it('names the first unknown word', () => {
    expect(detailOf('=1+FOO(2)').word).toBeUndefined()
    expect(formulaErrorWords(fail('#NAME?', 'unknown-name'), detailOf('=1+bar'))).toBe('BAR isn’t a function or a word formulas know.')
  })

  it('says a field can’t be read yet when the tree holds a field read and no name', () => {
    const text = '=THIS[[[id:a][Price]]]'
    expect(errorDetail(text, parseFormula(text, DOT)).field).toBe(true)
    expect(formulaErrorWords(fail('#NAME?', 'unknown-name'), { field: true })).toBe('Properties can’t be read in a formula yet.')
  })
})
