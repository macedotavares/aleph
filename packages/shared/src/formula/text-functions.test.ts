// The text functions (#1695). Each expected value is what LibreOffice gives
// for the same formula, except where Aleph differs on purpose (docs/spec.md
// §6.8): the oracle's corpus (`oracle/corpus.ts`) holds LibreOffice's recorded
// answers, and says why at each entry where Aleph's differs.

import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import type { FormulaValue } from '../types/formula.js'
import { evaluateText, oneValue } from './evaluate.js'
import { DOT, testWorld, type TestWorldSpec } from './test-world.js'
import { date } from './values.js'

const COMMA = { ...DOT, decimalMark: ',' as const }

function show(v: FormulaValue): string {
  switch (v.kind) {
    case 'number':
      return String(v.value)
    case 'text':
      return JSON.stringify(v.value)
    case 'boolean':
      return v.value ? 'TRUE' : 'FALSE'
    case 'date':
      return v.minutes === undefined ? v.day : `${v.day}+${v.minutes}m`
    case 'error':
      return `${v.code} ${v.why}`
    case 'empty':
      return 'empty'
  }
}

const world: TestWorldSpec = {
  self: 'f',
  nodes: {
    names: { value: 'Names', rows: ['n1', 'n2', 'n3', 'n4'] },
    n1: { value: 'Ada' },
    n2: { value: 'Grace' },
    n3: {},
    n4: { value: 'Alan' },
    boom: { value: 'x', rows: ['b1', 'b2'] },
    b1: { value: 1 },
    b2: { formula: '=1/0' },
  },
}

const run = (formula: string, options = DOT): string => {
  const result = evaluateText(formula, testWorld(world, options), options)
  if (result === null) throw new Error('no formula')
  return show(oneValue(result.value))
}
const L = (id: string): string => formatOrgLink(id, id)

describe('length and pieces', () => {
  it.each([
    ['=LEN("hello")', '5'],
    ['=LEN("")', '0'],
    ['=LEN(12.50)', '4'],
    ['=LEFT("hello";2)', '"he"'],
    ['=LEFT("hello")', '"h"'],
    ['=LEFT("hello";9)', '"hello"'],
    ['=LEFT("hello";0)', '""'],
    ['=LEFT("hello";1.9)', '"h"'],
    ['=RIGHT("hello";3)', '"llo"'],
    ['=RIGHT("hello")', '"o"'],
    ['=RIGHT("hello";0)', '""'],
    ['=RIGHT("hello";9)', '"hello"'],
    ['=MID("hello";2;3)', '"ell"'],
    ['=MID("hello";4;9)', '"lo"'],
    ['=MID("hello";9;2)', '""'],
    ['=LEFT("hello";-1)', '#VALUE! bad-count'],
    ['=MID("hello";0;2)', '#VALUE! bad-count'],
    ['=MID("hello";1;-2)', '#VALUE! bad-count'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('case and spacing', () => {
  it.each([
    ['=UPPER("Ada Lovelace")', '"ADA LOVELACE"'],
    ['=LOWER("Ada LOVELACE")', '"ada lovelace"'],
    ['=PROPER("ada lovelace")', '"Ada Lovelace"'],
    ['=PROPER("o\'neil 2nd JOHN-PAUL")', '"O\'Neil 2Nd John-Paul"'],
    ['=TRIM("  a   b  ")', '"a b"'],
    ['=TRIM("a\u00a0 b")', '"a\u00a0 b"'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('joining', () => {
  it.each([
    ['=CONCAT("a";"b";1;TRUE)', '"ab11"'],
    ['=CONCAT()', '#ERROR! arguments'],
    [`=CONCAT(${L('names')})`, '"AdaGraceAlan"'],
    ['=TEXTJOIN(", ";TRUE;"a";"";"b")', '"a, b"'],
    ['=TEXTJOIN(", ";FALSE;"a";"";"b")', '"a, , b"'],
    [`=TEXTJOIN(", ";TRUE;${L('names')})`, '"Ada, Grace, Alan"'],
    [`=TEXTJOIN("-";FALSE;${L('names')})`, '"Ada-Grace--Alan"'],
    [`=TEXTJOIN(", ";TRUE;${L('boom')})`, '#DIV/0! division-by-zero'],
    ['=TEXTJOIN(", ";"maybe";"a")', '#VALUE! wrong-type'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('finding and replacing', () => {
  it.each([
    ['=FIND("l";"hello")', '3'],
    ['=FIND("L";"hello")', '#VALUE! not-found'],
    ['=FIND("l";"hello";4)', '4'],
    ['=FIND("";"hello")', '1'],
    ['=FIND("l";"hello";7)', '#VALUE! bad-count'],
    ['=FIND("l";"hello";0)', '#VALUE! bad-count'],
    ['=FIND("*";"a*b")', '2'],
    ['=SEARCH("L";"hello")', '3'],
    ['=SEARCH("h*o";"say hello")', '5'],
    ['=SEARCH("h?l";"say hello")', '5'],
    ['=SEARCH("~*";"a*b")', '2'],
    ['=SEARCH(".";"a.b")', '2'],
    ['=SEARCH("z";"hello")', '#VALUE! not-found'],
    ['=SUBSTITUTE("a-b-c";"-";"+")', '"a+b+c"'],
    ['=SUBSTITUTE("a-b-c";"-";"+";2)', '"a-b+c"'],
    ['=SUBSTITUTE("a-b-c";"-";"+";5)', '"a-b-c"'],
    ['=SUBSTITUTE("abc";"";"x")', '"abc"'],
    ['=SUBSTITUTE("Abc";"a";"x")', '"Abc"'],
    ['=SUBSTITUTE("aaa";"aa";"b")', '"ba"'],
    ['=SUBSTITUTE("abc";"b";"x";0)', '#VALUE! bad-count'],
    ['=REPLACE("hello";2;3;"ipp")', '"hippo"'],
    ['=REPLACE("hello";9;1;"!")', '"hello!"'],
    ['=REPLACE("hello";1;0;">")', '">hello"'],
    ['=REPLACE("hello";0;1;"x")', '#VALUE! bad-count'],
    ['=EXACT("a";"a")', 'TRUE'],
    ['=EXACT("a";"A")', 'FALSE'],
    ['=EXACT(1;"1")', 'TRUE'],
    ['=REPT("ab";3)', '"ababab"'],
    ['=REPT("ab";0)', '""'],
    ['=REPT("ab";-1)', '#VALUE! bad-count'],
    ['=REPT("ab";100000)', '#NUM! out-of-range'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('text and numbers', () => {
  it.each([
    ['=VALUE("12.5")', '12.5'],
    ['=VALUE(" 7 ")', '7'],
    ['=VALUE("1,234.5")', '1234.5'],
    ['=VALUE("50%")', '0.5'],
    ['=VALUE("abc")', '#VALUE! not-a-number'],
    ['=VALUE("")', '#VALUE! not-a-number'],
    ['=VALUE(3)', '3'],
    ['=VALUE("2026-12-01")', '2026-12-01'],
    ['=TEXT(1234.567;"0.00")', '"1234.57"'],
    ['=TEXT(1234.567;"#,##0")', '"1,235"'],
    ['=TEXT(1234.567;"#,##0.0")', '"1,234.6"'],
    ['=TEXT(0.5;"0%")', '"50%"'],
    ['=TEXT(0.256;"0.0%")', '"25.6%"'],
    ['=TEXT(5;"000")', '"005"'],
    ['=TEXT(0.5;"#.00")', '".50"'],
    ['=TEXT(1.5;"0.##")', '"1.5"'],
    ['=TEXT(2;"0.##")', '"2."'],
    ['=TEXT(-3;"0.0")', '"-3.0"'],
    ['=TEXT(-3;"0;(0)")', '"(3)"'],
    ['=TEXT(0;"0;-0;""zero""")', '"zero"'],
    ['=TEXT(1234567;"0,")', '"1235"'],
    ['=TEXT(12;"""EUR ""0.00")', '"EUR 12.00"'],
    ['=TEXT(12;"0 \\k\\g")', '"12 kg"'],
    ['=TEXT("abc";"0.00")', '"abc"'],
    ['=TEXT("3.5";"0.00")', '"3.50"'],
    ['=TEXT(TRUE;"0")', '"1"'],
    ['=TEXT(1;"0.0.0.x")', '#VALUE! bad-format'],
    ['=TEXT(1;"0 q")', '#VALUE! bad-format'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })

  it('writes a number with the workspace’s marks', () => {
    expect(run('=TEXT(1234,567;"#,##0.00")', COMMA)).toBe('"1.234,57"')
    expect(run('=VALUE("12,5")', COMMA)).toBe('12.5')
  })

  it('writes dates by their format, and no serial number is ever read', () => {
    const at = (format: string, value: FormulaValue): string => {
      const result = evaluateText(`=TEXT(${L('x')};"${format}")`, testWorld({ self: 'f', nodes: { x: { value } } }), DOT)
      return show((result as { value: FormulaValue }).value)
    }
    expect(at('yyyy-mm-dd', date('2026-12-01'))).toBe('"2026-12-01"')
    expect(at('d mmmm yyyy', date('2026-03-05'))).toBe('"5 March 2026"')
    expect(at('ddd d mmm yy', date('2026-12-01'))).toBe('"Tue 1 Dec 26"')
    expect(at('dddd', date('2026-12-06'))).toBe('"Sunday"')
    expect(at('hh:mm', date('2026-12-01', 14 * 60 + 5))).toBe('"14:05"')
    expect(at('h:mm AM/PM', date('2026-12-01', 14 * 60 + 5))).toBe('"2:05 PM"')
    expect(at('h:mm AM/PM', date('2026-12-01', 5))).toBe('"12:05 AM"')
    expect(at('mm/yyyy', date('2026-12-01'))).toBe('"12/2026"')
    expect(at('0.00', date('2026-12-01'))).toBe('#VALUE! wrong-type')
    expect(at('yyyy', { kind: 'number', value: 46000 })).toBe('#VALUE! wrong-type')
  })
})

describe('patterns', () => {
  it.each([
    ['=REGEX("order 123 of 456";"\\d+")', '"123"'],
    ['=REGEX("order 123 of 456";"\\d+";;2)', '"456"'],
    ['=REGEX("order 123 of 456";"\\d+";;-1)', '"456"'],
    ['=REGEX("order 123 of 456";"\\d+";;3)', '#N/A no-match'],
    ['=REGEX("abc";"\\d+")', '#N/A no-match'],
    ['=REGEX("abc";"\\d+";"#")', '"abc"'],
    ['=REGEX("a1b22";"\\d+";"#")', '"a#b22"'],
    ['=REGEX("a1b22";"\\d+";"#";"g")', '"a#b#"'],
    ['=REGEX("a1b22";"\\d+";"#";2)', '"a1b#"'],
    ['=REGEX("a1b22";"\\d+";"#";-2)', '"a#b22"'],
    ['=REGEX("ADA";"a";"x";"gi")', '"xDx"'],
    ['=REGEX("ADA";"a";"x";"g")', '"ADA"'],
    ['=REGEX("ada@example.org";".*@(.+)$";"$1")', '"example.org"'],
    ['=REGEX("ada@example.org";"@(.+)$";"$1")', '"adaexample.org"'],
    ['=REGEX("Ada Lovelace";"(\\w+) (\\w+)";"$2, $1")', '"Lovelace, Ada"'],
    ['=REGEX("price";"price";"$$5 ($0)")', '"$5 (price)"'],
    ['=REGEX("abc";"b";"")', '"ac"'],
    ['=REGEX("abc";"(")', '#VALUE! bad-pattern'],
    ['=REGEX("abc";"b";"x";"z")', '#VALUE! bad-pattern'],
    ['=REGEX("abc";"b";"x";0)', '#VALUE! bad-count'],
    ['=REGEX("a-b";"a\\-b")', '"a-b"'],
    ['=REGEX("ab";"";"-";"g")', '"-a-b-"'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('errors and lists', () => {
  it('passes an error argument on', () => {
    expect(run('=LEN(1/0)')).toBe('#DIV/0! division-by-zero')
    expect(run('=UPPER(1/0)')).toBe('#DIV/0! division-by-zero')
    expect(run('=REGEX("a";1/0)')).toBe('#DIV/0! division-by-zero')
  })

  it('reads a link where one value is taken as that node’s own text', () => {
    expect(run(`=LEN(${L('names')})`)).toBe('5')
    expect(run(`=UPPER(${L('n2')})`)).toBe('"GRACE"')
  })

  it('counts the wrong number of arguments', () => {
    expect(run('=LEFT()')).toBe('#ERROR! arguments')
    expect(run('=MID("a";1)')).toBe('#ERROR! arguments')
    expect(run('=LEN("a";"b")')).toBe('#ERROR! arguments')
    expect(run('=TEXTJOIN(",";TRUE)')).toBe('#ERROR! arguments')
  })

  it('writes a date and a number as & does', () => {
    expect(run('=LEN(TODAY())')).toBe('10')
    expect(run('=CONCAT(1/4;" ";TODAY())')).toBe('"0.25 2026-12-01"')
  })
})

describe('a tag’s text built from its fields (backlog #31, D3)', () => {
  const field = (id: string): string => `[@${formatOrgLink(id, id)}]`
  const title = `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(" · "; TRUE; TEXTJOIN(", "; TRUE; ${field('who')}); TEXT(${field('when')}; "d mmm")))`
  const built = (typed: string, who: readonly string[], when: FormulaValue | null): string => {
    const spec: TestWorldSpec = { self: 'm', typed, across: true, nodes: { m: { fields: { who, ...(when === null ? {} : { when }) } } } }
    const result = evaluateText(title, testWorld(spec), DOT)
    return show((result as { value: FormulaValue }).value)
  }

  it('writes an empty value under a date format as empty text, and as 0 under a number format', () => {
    const at = (format: string): string => {
      const result = evaluateText(`=TEXT(${field('none')};"${format}")`, testWorld({ self: 'f', nodes: { f: {} } }), DOT)
      return show((result as { value: FormulaValue }).value)
    }
    expect(at('d mmm')).toBe('""')
    expect(at('yyyy-mm-dd hh:mm')).toBe('""')
    expect(at('0')).toBe('"0"')
    expect(at('0.00')).toBe('"0.00"')
  })

  it.each([
    ['Kickoff', ['Rita Moura', 'Tomás Vale'], date('2026-10-16'), '"Kickoff — Rita Moura, Tomás Vale · 16 Oct"'],
    ['Kickoff', [], date('2026-10-16'), '"Kickoff — 16 Oct"'],
    ['', ['Rita Moura'], date('2026-10-16'), '"Rita Moura · 16 Oct"'],
    ['Kickoff', [], null, '"Kickoff"'],
    ['', [], null, '""'],
  ] as const)('“%s” with %j on %j reads %s', (typed, who, when, expected) => {
    expect(built(typed, who, when)).toBe(expected)
  })
})
