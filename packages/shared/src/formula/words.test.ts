import { describe, expect, it } from 'vitest'
import type { FormulaWhy } from '../types/formula.js'
import { formulaOptionsFor } from './canonical.js'
import { FORMULA_SIGNATURES } from './functions.js'
import { FORMULA_WORDS, parseFormula } from './parse.js'
import { ERRORS, fail } from './values.js'
import { ancestorMissingWords, errorDetail, FORMULA_FUNCTION_WORDS, FORMULA_WORD_WORDS, formulaErrorWords } from './words.js'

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
  ['not-shared', '#REF!'],
  ['cycle', '#REF!'],
  ['division-by-zero', '#DIV/0!'],
  ['out-of-range', '#NUM!'],
  ['lists-differ', '#VALUE!'],
  ['field-gone', '#REF!'],
  ['unknown-field', '#NAME?'],
  ['per-node', '#VALUE!'],
  ['no-ancestor', '#REF!'],
  ['untagged', '#REF!'],
  ['not-a-level', '#NUM!'],
  ['not-a-node', '#VALUE!'],
  ['not-nodes', '#VALUE!'],
  ['bad-order', '#VALUE!'],
  ['title', '#VALUE!'],
]

/** The words no copy holds: the tone rules' intensifiers and antitheses. */
const BANNED = /\b(genuinely|honestly|truly|frankly|really|actually)\b|rather than|instead of|, not |not .* but /iu

function detailOf(text: string) {
  return errorDetail(text, parseFormula(text, DOT))
}

describe('the picker’s descriptions (FX3)', () => {
  it('describe every function', () => {
    const names = FORMULA_SIGNATURES.map((f) => f.name)
    for (const name of names) expect(FORMULA_FUNCTION_WORDS[name], name).toMatch(/\S/u)
    expect(Object.keys(FORMULA_FUNCTION_WORDS).sort()).toEqual([...names].sort())
  })

  it('describe every word, THIS among them since a node’s place offers it (FX6), and TRUE and FALSE', () => {
    expect(Object.keys(FORMULA_WORD_WORDS).sort()).toEqual([...FORMULA_WORDS, 'TRUE', 'FALSE'].sort())
    expect(FORMULA_WORD_WORDS.THIS).toBe('This formula’s node')
  })

  it('are phrases with no full stop, no banned word and no antithesis', () => {
    for (const text of [...Object.values(FORMULA_FUNCTION_WORDS), ...Object.values(FORMULA_WORD_WORDS)]) {
      expect(text).not.toMatch(BANNED)
      expect(text).not.toMatch(/\.$/u)
      expect(text).not.toMatch(/'/u)
    }
  })
})

describe('formulaErrorWords', () => {
  it.each(WHYS)('has words for %s', (why, code) => {
    const words = formulaErrorWords(fail(code, why), { word: 'FOO', rest: 'x +' })
    expect(words.length).toBeGreaterThan(8)
  })

  it('has no banned word and no antithesis', () => {
    for (const [why, code] of WHYS) expect(formulaErrorWords(fail(code, why), { word: 'FOO', rest: 'x' })).not.toMatch(BANNED)
  })

  it('says a list stands where one value goes, and that two lists differ (FX6)', () => {
    expect(formulaErrorWords(ERRORS.listAsValue)).toBe('A list is here where one value goes. SUM(…) adds it up, and COUNT(…) counts it.')
    expect(formulaErrorWords(ERRORS.listsDiffer)).toBe('Two lists here differ in length. Give them the same number of items.')
  })

  it('says a property is read on nodes, and what a sort order is (FX6)', () => {
    expect(formulaErrorWords(ERRORS.notANode)).toBe('A node goes here: a link, THIS, PARENT or ANCESTOR(…).')
    expect(formulaErrorWords(ERRORS.notNodes)).toBe('A property is read on nodes. This list holds plain values.')
    expect(formulaErrorWords(ERRORS.badOrder)).toBe('A sort order is 1, smallest first, or -1, largest first.')
  })

  it('names the first unknown word inside LET, in a value or in the calculation (FX6)', () => {
    expect(detailOf('=LET(a; nope; a)')).toEqual({ word: 'nope' })
    expect(detailOf('=LET(a; 1; a + other)')).toEqual({ word: 'other' })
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

  it('names where a half-typed formula stops, never quoting nothing (backlog #1575)', () => {
    const words = (text: string) => formulaErrorWords(fail('#ERROR!', 'parse'), detailOf(text))
    expect(words('=[@')).toBe('This formula stops after “[@”. Finish it there.')
    expect(words('=SUM(')).toBe('This formula stops after “SUM(”. Finish it there.')
    expect(words('Total = 1 +')).toBe('This formula stops after “1 +”. Finish it there.')
    // Its last 12 characters, … before them.
    expect(words('=SUM(1;2;3;4;5;6')).toBe('This formula stops after “…(1;2;3;4;5;6”. Finish it there.')
    expect(words('=[@')).not.toMatch(BANNED)
    expect(words('=[@')).not.toMatch(/“”/u)
  })

  it('says a word typed before [ is no list yet, and how to link one (backlog #1563)', () => {
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('=SUM(invoice[Total])'))).toBe(
      '“invoice” isn’t linked to a node or a tag. Type @ and pick it from the list.',
    )
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('=SUM(invoice [Total]) + 2'))).toMatch(/^“invoice” isn’t linked/u)
    expect(formulaErrorWords(fail('#ERROR!', 'parse'), detailOf('=SUM(invoice[Total])'))).not.toMatch(BANNED)
    // A word that names a list, and a link, read as before.
    expect(detailOf('=SUM(CHILDREN[Total])').unlinked).toBeUndefined()
    expect(detailOf('=SUM([[id:a][invoice]][Total])').unlinked).toBeUndefined()
  })

  it('names the first unknown word', () => {
    expect(detailOf('=1+FOO(2)').word).toBeUndefined()
    expect(formulaErrorWords(fail('#NAME?', 'unknown-name'), detailOf('=1+bar'))).toBe('BAR isn’t a function or a word formulas know.')
  })

  it('names the property’s words for each FX4 why', () => {
    expect(formulaErrorWords(ERRORS.fieldGone)).toBe('A property this formula reads is in the Trash. Bring it back, or link another.')
    expect(formulaErrorWords(ERRORS.perNode)).toBe('A property’s formula here works out a value for each node, so it has none of its own.')
    expect(formulaErrorWords(ERRORS.unknownField, { fieldName: 'Unit price' })).toBe(
      '“Unit price” isn’t linked to a property. Type it again and pick it from the list.',
    )
    expect(formulaErrorWords(ERRORS.unknownField)).toBe('A name in brackets isn’t linked to a property. Type it again and pick it from the list.')
  })

  it('names the first name typed in a property’s brackets', () => {
    expect(detailOf('=1+[@Unit price]*[@Qty]').fieldName).toBe('Unit price')
    expect(detailOf('=SUM(CHILDREN[Total])').fieldName).toBe('Total')
    expect(formulaErrorWords(ERRORS.unknownField, detailOf('=[@Unit price]*2'))).toBe(
      '“Unit price” isn’t linked to a property. Type it again and pick it from the list.',
    )
  })

  it('no longer says properties can’t be read', () => {
    for (const [why, code] of WHYS) {
      expect(formulaErrorWords(fail(code, why), { word: 'FOO', rest: 'x', fieldName: 'Price' })).not.toMatch(/can’t be read in a formula yet/u)
    }
    const text = '=THIS[[[id:a][Price]]]'
    expect(errorDetail(text, parseFormula(text, DOT))).toEqual({})
  })
})

describe('the words for the nodes above (#1576)', () => {
  const meeting = '[[id:m1][meeting]]'
  const words = (text: string): string => {
    const parsed = parseFormula(text, DOT)
    const detail = errorDetail(text, parsed)
    const why = detail.tag === undefined ? 'no-ancestor' : 'untagged'
    return formulaErrorWords(why === 'untagged' ? ERRORS.untagged : ERRORS.noAncestor, detail)
  }

  it('names the count, or the parent, of the first PARENT or ANCESTOR', () => {
    expect(words('=PARENT[@Rate]')).toBe('This node has no parent. Move it under another node.')
    expect(words('=ANCESTOR(5)')).toBe('Fewer than 5 levels are above this node. Use a smaller count.')
    expect(words('=ANCESTOR(1+4)')).toBe('Fewer levels are above this node than ANCESTOR counts. Use a smaller count.')
    expect(errorDetail('=ANCESTOR(5)+PARENT', parseFormula('=ANCESTOR(5)+PARENT', DOT)).levels).toBe(5)
    // SIBLINGS reads the parent's rows: with no parent it says so (FX6, D9).
    expect(words('=SUM(SIBLINGS)')).toBe('This node has no parent. Move it under another node.')
  })

  it('names the tag of the first ANCESTOR by a tag', () => {
    expect(words(`=ANCESTOR(${meeting})[@Date]+7`)).toBe('No node above this one carries #meeting. Tag one, or move this node under one.')
  })

  it('names the member whose node it is, or another member where the shared node has more', () => {
    expect(formulaErrorWords(ERRORS.notShared, { sharer: 'Bea Sousa' })).toBe('This formula reads a node Bea Sousa hasn’t shared.')
    expect(formulaErrorWords(ERRORS.notShared)).toBe('This formula reads a node another member hasn’t shared.')
  })

  it('says a count must be whole and 1 or more', () => {
    expect(formulaErrorWords(ERRORS.notALevel)).toBe('ANCESTOR takes a whole number of levels, 1 or more: 1 is the parent.')
  })

  it('gives the picker’s empty list the same words', () => {
    expect(ancestorMissingWords('no-ancestor', { levels: 1 })).toBe('This node has no parent. Move it under another node.')
    expect(ancestorMissingWords('untagged', { tag: 'meeting' })).toBe(words(`=ANCESTOR(${meeting})`))
  })
})

describe('the words of a tag’s text formula (backlog #31)', () => {
  it('says its formula row has no value of its own', () => {
    expect(formulaErrorWords(ERRORS.title)).toBe('A tag’s text formula builds each row’s text, so it has no value of its own.')
  })

  it('names what it reads beyond the row', () => {
    const words = (titleRead: NonNullable<Parameters<typeof formulaErrorWords>[1]>['titleRead']) =>
      formulaErrorWords(ERRORS.title, { ...(titleRead === undefined ? {} : { titleRead }) })
    expect(words({ kind: 'word', word: 'PARENT' })).toBe('A tag’s text formula reads only the row it builds, and PARENT reads beyond it. Take it out.')
    expect(words({ kind: 'function', name: 'TODAY' })).toBe('A tag’s text formula reads only the row it builds, and TODAY(…) reads beyond it. Take it out.')
    expect(words({ kind: 'link' })).toBe('A tag’s text formula reads only the row it builds, and a link to another node reads beyond it. Take it out.')
    expect(words({ kind: 'property' })).toBe('A tag’s text formula reads only the row it builds, and another node’s property reads beyond it. Take it out.')
    expect(words({ kind: 'set-by', by: 'a formula' })).toBe(
      'A tag’s text formula reads only the row it builds, and a property set by a formula reads beyond it. Take it out.',
    )
    for (const read of [{ kind: 'link' }, { kind: 'property' }, { kind: 'word', word: 'ABOVE' }] as const) expect(words(read)).not.toMatch(BANNED)
  })
})
