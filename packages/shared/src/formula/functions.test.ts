import { describe, expect, it } from 'vitest'
import type { FormulaSignature } from '../types/formula.js'
import { argumentAt, FORMULA_SIGNATURES } from './functions.js'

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
  REGEXALL: ['text: value, any', 'pattern: value, any', 'flags: value, any, optional'],
  TEXTSPLIT: ['text: value, any', 'separator: value, any', 'ignore empty: value, test, optional', 'match mode: value, number, optional'],
  TEXTBEFORE: ['text: value, any', 'delimiter: value, any', 'instance: value, number, optional', 'match mode: value, number, optional'],
  TEXTAFTER: ['text: value, any', 'delimiter: value, any', 'instance: value, number, optional', 'match mode: value, number, optional'],
  FILTER: ['list: list, any', 'test: list, test', 'fallback: value, any, optional'],
  SORT: ['list: list, any', 'index: value, number, optional', 'order: value, number, optional'],
  SORTBY: ['list: list, any', 'by: list, any, repeat', 'order: value, number, optional, repeat'],
  UNIQUE: ['list: list, any', 'by column: value, test, optional', 'once: value, test, optional'],
  LET: ['name: value, any, repeat', 'value: either, any, repeat', 'calculation: either, any'],
  REFS: ['node: node, any', 'property: field, any, optional'],
  LINKS: ['node: node, any'],
  PLACES: ['node: node, any'],
  DESCENDANTS: ['node: node, any'],
  DAYOF: ['node: node, any'],
}

describe('FORMULA_SIGNATURES', () => {
  it('gives every argument of every function what it takes', () => {
    for (const f of FORMULA_SIGNATURES) for (const a of f.args) expect(['number', 'test', 'any', 'level']).toContain(a.takes)
  })

  it('lists the sixteen essentials, the nineteen text functions and the four that cut a text (#1695), ANCESTOR (#1576), and the four list functions, LET, the four graph functions and DAYOF (FX6)', () => {
    expect(FORMULA_SIGNATURES.map((f) => f.name).sort()).toEqual(Object.keys(TABLE).sort())
  })

  it('says which give a list, and that LET gives what its calculation does', () => {
    expect(FORMULA_SIGNATURES.filter((f) => f.gives === 'list').map((f) => f.name)).toEqual([
      'FILTER',
      'SORT',
      'SORTBY',
      'UNIQUE',
      'REFS',
      'LINKS',
      'PLACES',
      'DESCENDANTS',
      'TEXTSPLIT',
      'REGEXALL',
    ])
    expect(FORMULA_SIGNATURES.find((f) => f.name === 'LET')?.gives).toBe('value')
    // DAYOF gives a node's day, and a list of days only for a list of nodes.
    expect(FORMULA_SIGNATURES.find((f) => f.name === 'DAYOF')?.gives).toBe('date')
  })

  it.each([
    ['SUM', [0, 0, 0, 0]],
    ['IF', [0, 1, 2, -1]],
    ['TEXTJOIN', [0, 1, 2, 2, 2]],
    // Repeated arguments side by side take turns.
    ['SORTBY', [0, 1, 2, 1, 2, 1]],
    // LET's calculation is what each turn after the first starts with.
    ['LET', [0, 1, 2, 1, 2, 1]],
    ['TODAY', [-1]],
  ] as const)('places each argument of a call to %s', (name, places) => {
    const f = FORMULA_SIGNATURES.find((s) => s.name === name)
    if (f === undefined) throw new Error(`${name} is missing`)
    expect(places.map((_, index) => argumentAt(f, index))).toEqual(places)
    expect(argumentAt(f, -1)).toBe(-1)
  })

  it.each(Object.entries(TABLE))('%s takes what the table says', (name, args) => {
    const f = FORMULA_SIGNATURES.find((s) => s.name === name)
    if (f === undefined) throw new Error(`${name} is missing`)
    expect(argsOf(f)).toEqual(args)
  })
})
