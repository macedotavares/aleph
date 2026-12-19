import { describe, expect, it } from 'vitest'
import type { FormulaSignature } from '../types/formula.js'
import { FORMULA_SIGNATURES } from './functions.js'

/** Each argument written as `name: slot, takes`, with `optional` and `repeat` marked (FX3 plan 2.2). */
function argsOf(f: FormulaSignature): string[] {
  return f.args.map((a) => `${a.name}: ${a.slot}, ${a.takes}${a.optional === true ? ', optional' : ''}${a.repeat === true ? ', repeat' : ''}`)
}

const TABLE: Record<string, string[]> = {
  SUM: ['number: either, number, repeat'],
  AVERAGE: ['number: either, number, repeat'],
  MIN: ['number: either, number, repeat'],
  MAX: ['number: either, number, repeat'],
  COUNT: ['value: either, any, repeat'],
  COUNTA: ['value: either, any, repeat'],
  ROUND: ['number: value, number', 'digits: value, number, optional'],
  ABS: ['number: value, number'],
  IF: ['test: value, test', 'then: value, any', 'else: value, any, optional'],
  AND: ['test: either, test, repeat'],
  OR: ['test: either, test, repeat'],
  NOT: ['test: value, test'],
  IFERROR: ['value: value, any', 'fallback: value, any'],
  SUMIF: ['list: list, any', 'criterion: value, any', 'sum list: list, any, optional'],
  COUNTIF: ['list: list, any', 'criterion: value, any'],
  TODAY: [],
  ANCESTOR: ['levels or tag: value, level'],
  LEN: ['text: value, any'],
  LEFT: ['text: value, any', 'count: value, number, optional'],
  RIGHT: ['text: value, any', 'count: value, number, optional'],
  MID: ['text: value, any', 'start: value, number', 'count: value, number'],
  UPPER: ['text: value, any'],
  LOWER: ['text: value, any'],
  PROPER: ['text: value, any'],
  TRIM: ['text: value, any'],
  CONCAT: ['text: either, any, repeat'],
  TEXTJOIN: ['separator: value, any', 'skip empty: value, test', 'text: either, any, repeat'],
  FIND: ['find: value, any', 'within: value, any', 'start: value, number, optional'],
  SEARCH: ['find: value, any', 'within: value, any', 'start: value, number, optional'],
  SUBSTITUTE: ['text: value, any', 'old: value, any', 'new: value, any', 'occurrence: value, number, optional'],
  REPLACE: ['text: value, any', 'start: value, number', 'count: value, number', 'new: value, any'],
  EXACT: ['first: value, any', 'second: value, any'],
  REPT: ['text: value, any', 'times: value, number'],
  TEXT: ['value: value, any', 'format: value, any'],
  VALUE: ['text: value, any'],
  REGEX: ['text: value, any', 'pattern: value, any', 'replacement: value, any, optional', 'flags or occurrence: value, any, optional'],
}

describe('FORMULA_SIGNATURES', () => {
  it('gives every argument of every function what it takes', () => {
    for (const f of FORMULA_SIGNATURES) for (const a of f.args) expect(['number', 'test', 'any', 'level']).toContain(a.takes)
  })

  it('lists the sixteen essentials, the nineteen text functions (#1695) and ANCESTOR (#1576)', () => {
    expect(FORMULA_SIGNATURES.map((f) => f.name).sort()).toEqual(Object.keys(TABLE).sort())
  })

  it.each(Object.entries(TABLE))('%s takes what the table says', (name, args) => {
    const f = FORMULA_SIGNATURES.find((s) => s.name === name)
    if (f === undefined) throw new Error(`${name} is missing`)
    expect(argsOf(f)).toEqual(args)
  })
})
