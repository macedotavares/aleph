// TEXTSPLIT, REGEXALL, TEXTBEFORE and TEXTAFTER (#1695 step 2). The values
// are what Excel and LibreOffice give for the same formula, except where a
// test says Aleph differs on purpose (docs/spec.md §6.8). They are not yet in
// the oracle's corpus: LibreOffice 24.8 has TEXTBEFORE and TEXTAFTER but no
// TEXTSPLIT, and REGEXALL is Aleph's own.

import { describe, expect, it } from 'vitest'
import type { FormulaValue } from '../types/formula.js'
import { evaluateText, oneValue } from './evaluate.js'
import { DOT, testWorld } from './test-world.js'

function show(v: FormulaValue): string {
  switch (v.kind) {
    case 'number':
      return String(v.value)
    case 'text':
      return JSON.stringify(v.value)
    case 'error':
      return `${v.code} ${v.why}`
    default:
      return v.kind
  }
}

const world = { self: 'f', nodes: { names: { value: 'Names', rows: ['n1', 'n2'] }, n1: { value: 'Ada Byron' }, n2: { value: 'Grace Hopper' } } }

/** A result as one value, or as its list written `[a, b]`. */
function run(formula: string): string {
  const result = evaluateText(formula, testWorld(world, DOT), DOT)
  if (result === null) throw new Error('no formula')
  if (result.value.kind !== 'list') return show(oneValue(result.value))
  const list = result.list
  if (list === null) throw new Error('a list result with no list')
  return `[${Array.from({ length: list.length }, (_, i) => show(list.value(i))).join(', ')}]`
}

describe('TEXTSPLIT', () => {
  it.each([
    ['=TEXTSPLIT("a,b,c";",")', '["a", "b", "c"]'],
    ['=TEXTSPLIT("a, b, c";", ")', '["a", "b", "c"]'],
    ['=TEXTSPLIT("a,,b";",")', '["a", "", "b"]'],
    ['=TEXTSPLIT("a,,b";",";TRUE)', '["a", "b"]'],
    ['=TEXTSPLIT(",a,";",")', '["", "a", ""]'],
    ['=TEXTSPLIT("";",")', '[""]'],
    ['=TEXTSPLIT("";",";TRUE)', '[]'],
    ['=TEXTSPLIT("no separator";",")', '["no separator"]'],
    ['=TEXTSPLIT("a.b.c";".")', '["a", "b", "c"]'],
    ['=TEXTSPLIT("aXbxc";"x")', '["aXb", "c"]'],
    ['=TEXTSPLIT("aXbxc";"x";FALSE;1)', '["a", "b", "c"]'],
    ['=TEXTSPLIT("a,b";"")', '#VALUE! wrong-type'],
    ['=TEXTSPLIT("a,b";",";FALSE;2)', '#VALUE! bad-count'],
    ['=TEXTSPLIT("a,b";",";"maybe")', '#VALUE! wrong-type'],
    ['=TEXTSPLIT(1/0;",")', '#DIV/0! division-by-zero'],
    ['=TEXTSPLIT(12.5;".")', '["12", "5"]'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })

  it('works inside the functions that take a list', () => {
    expect(run('=TEXTJOIN("-";TRUE;TEXTSPLIT("a b c";" "))')).toBe('"a-b-c"')
    expect(run('=COUNTA(TEXTSPLIT("a b c d";" "))')).toBe('4')
    expect(run('=UPPER(TEXTSPLIT("a b";" "))')).toBe('["A", "B"]')
  })

  it('takes one text: a list where it is taken is an error', () => {
    expect(run('=TEXTSPLIT(TEXTSPLIT("a b";" ");",")')).toBe('#VALUE! list-as-value')
  })
})

describe('REGEXALL', () => {
  it.each([
    ['=REGEXALL("a1 b22 c333";"[0-9]+")', '["1", "22", "333"]'],
    ['=REGEXALL("no digits";"[0-9]+")', '[]'],
    ['=REGEXALL("Ab aB";"ab")', '[]'],
    ['=REGEXALL("Ab aB";"ab";"i")', '["Ab", "aB"]'],
    ['=REGEXALL("x@y.org, z@w.net";"[a-z]+@[a-z.]+")', '["x@y.org", "z@w.net"]'],
    ['=REGEXALL("ab";"(")', '#VALUE! bad-pattern'],
    ['=REGEXALL("ab";"a";"g")', '#VALUE! bad-pattern'],
    ['=REGEXALL("ab";"a";"ii")', '#VALUE! bad-pattern'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })
})

describe('TEXTBEFORE and TEXTAFTER', () => {
  it.each([
    ['=TEXTBEFORE("a-b-c";"-")', '"a"'],
    ['=TEXTAFTER("a-b-c";"-")', '"b-c"'],
    ['=TEXTBEFORE("a-b-c";"-";2)', '"a-b"'],
    ['=TEXTAFTER("a-b-c";"-";2)', '"c"'],
    ['=TEXTBEFORE("a-b-c";"-";-1)', '"a-b"'],
    ['=TEXTAFTER("a-b-c";"-";-1)', '"c"'],
    ['=TEXTAFTER("a-b-c";"-";-2)', '"b-c"'],
    ['=TEXTBEFORE("a-b-c";"-";3)', '#N/A no-match'],
    ['=TEXTAFTER("a-b-c";"-";-3)', '#N/A no-match'],
    ['=TEXTAFTER("abc";"x")', '#N/A no-match'],
    ['=TEXTBEFORE("a-b";"-";0)', '#VALUE! bad-count'],
    ['=TEXTBEFORE("aXb";"x")', '#N/A no-match'],
    ['=TEXTBEFORE("aXb";"x";1;1)', '"a"'],
    ['=TEXTAFTER("aXb";"x";1;1)', '"b"'],
    ['=TEXTBEFORE("abc";"")', '""'],
    ['=TEXTAFTER("abc";"")', '"abc"'],
    ['=TEXTBEFORE("abc";"";-1)', '"abc"'],
    ['=TEXTAFTER("abc";"";-1)', '""'],
    ['=TEXTBEFORE("a.b";".")', '"a"'],
    ['=TEXTBEFORE("a-b";"-";1;2)', '#VALUE! bad-count'],
  ])('%s is %s', (formula, expected) => {
    expect(run(formula)).toBe(expected)
  })

  it('runs once per item of a list', () => {
    expect(run('=TEXTBEFORE(TEXTSPLIT("Ada Byron,Grace Hopper";",");" ")')).toBe('["Ada", "Grace"]')
    expect(run('=TEXTAFTER(TEXTSPLIT("a-1 b-2";" ");"-")')).toBe('["1", "2"]')
  })
})
