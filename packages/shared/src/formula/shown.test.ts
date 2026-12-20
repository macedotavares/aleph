import { describe, expect, it } from 'vitest'
import type { FormulaListValue, FormulaValue } from '../types/formula.js'
import { date, fail, num, text } from './values.js'
import { formulaShown, groupedNumber, keptShownText } from './shown.js'

const NNBSP = ' '
const DOT = { decimalMark: '.' as const }
const COMMA = { decimalMark: ',' as const }

describe('groupedNumber', () => {
  it('groups the whole part in threes from four digits', () => {
    expect(groupedNumber(965, '.')).toBe('965')
    expect(groupedNumber(1234, '.')).toBe(`1${NNBSP}234`)
    expect(groupedNumber(11580, '.')).toBe(`11${NNBSP}580`)
    expect(groupedNumber(-1234567, '.')).toBe(`-1${NNBSP}234${NNBSP}567`)
  })

  it('writes the workspace’s decimal mark and leaves the fraction ungrouped', () => {
    expect(groupedNumber(1234567.5, ',')).toBe(`1${NNBSP}234${NNBSP}567,5`)
    expect(groupedNumber(1234.56789, '.')).toBe(`1${NNBSP}234.56789`)
  })

  it('keeps 15 significant digits and leaves an exponent alone', () => {
    expect(groupedNumber(0.1 + 0.2, '.')).toBe('0.3')
    expect(groupedNumber(1 / 3, '.')).toBe('0.333333333333333')
    expect(groupedNumber(1e21, '.')).toBe('1E+21')
  })
})

describe('formulaShown', () => {
  it('shows each kind of value', () => {
    expect(formulaShown(num(11580), DOT).text).toBe(`11${NNBSP}580`)
    expect(formulaShown({ kind: 'text', value: 'Over' }, DOT).text).toBe('Over')
    expect(formulaShown({ kind: 'boolean', value: true }, DOT).text).toBe('TRUE')
    expect(formulaShown({ kind: 'boolean', value: false }, DOT).text).toBe('FALSE')
    expect(formulaShown({ kind: 'empty' }, DOT).text).toBe('')
  })

  it('shows a date as the Calendar writes it, with its time', () => {
    expect(formulaShown(date('2012-12-27'), DOT).text).toBe('Thursday, 27 December 2012')
    expect(formulaShown(date('2012-12-27', 570), DOT).text).toBe('Thursday, 27 December 2012 09:30')
  })

  it('shows an error as its token, with its words', () => {
    const shown = formulaShown(fail('#DIV/0!', 'division-by-zero'), COMMA)
    expect(shown.text).toBe('#DIV/0!')
    expect(shown.error).toEqual({ code: '#DIV/0!', words: 'This formula divides by zero.' })
  })

  it('shows a node missing above with its token and the count it names (#1576)', () => {
    expect(formulaShown(fail('#REF!', 'no-ancestor'), DOT, { levels: 5 }).error).toEqual({
      code: '#REF!',
      words: 'Fewer than 5 levels are above this node. Use a smaller count.',
    })
    expect(formulaShown(fail('#NUM!', 'not-a-level'), DOT).text).toBe('#NUM!')
  })
})

describe('a list in words (FX6)', () => {
  const list = (items: readonly FormulaValue[], of: FormulaListValue['of'] = 'values', length = items.length): FormulaListValue => ({
    kind: 'list',
    of,
    length,
    head: items,
    rev: 1,
  })
  const names = (...all: string[]): FormulaValue[] => all.map((name) => text(name))

  it('says None for an empty list, and names up to three items', () => {
    expect(formulaShown(list([]), DOT).text).toBe('None')
    expect(formulaShown(list(names('Ana')), DOT).text).toBe('Ana')
    expect(formulaShown(list(names('Ana', 'Rui')), DOT).text).toBe('Ana and Rui')
    expect(formulaShown(list(names('Ana', 'Rui', 'Eva')), DOT).text).toBe('Ana, Rui and Eva')
  })

  it('names two items past three, and counts the rest', () => {
    expect(formulaShown(list(names('Ana', 'Rui', 'Eva', 'Ivo')), DOT).text).toBe('Ana, Rui and 2 more')
    expect(formulaShown(list(names('Ana', 'Rui', 'Eva', 'Ivo', 'Lia')), DOT).text).toBe('Ana, Rui and 3 more')
    // A long list's summary holds its first items alone: the count is the list's.
    expect(formulaShown(list(names('Ana', 'Rui'), 'nodes', 1202), DOT).text).toBe(`Ana, Rui and 1${NNBSP}200 more`)
  })

  it('shows an item as a result shows, a node’s as a value’s', () => {
    expect(formulaShown(list([num(1234.5), date('2012-05-03')]), COMMA).text).toBe(`1${NNBSP}234,5 and Thursday, 3 May 2012`)
    expect(formulaShown(list([num(5), num(4), num(4), num(3), num(2)]), DOT).text).toBe('5, 4 and 3 more')
    expect(formulaShown(list([fail('#DIV/0!', 'division-by-zero'), { kind: 'boolean', value: true }]), DOT).text).toBe('#DIV/0! and TRUE')
    expect(formulaShown(list(names('Fix the door', 'Order felt'), 'nodes'), DOT)).toEqual({ text: 'Fix the door and Order felt' })
  })

  it('cuts an item’s text at 24 characters', () => {
    const long = 'Measure the window in the back room'
    expect(formulaShown(list(names(long, 'Order felt')), DOT).text).toBe('Measure the window in th… and Order felt')
    expect(formulaShown(list(names('A'.repeat(24))), DOT).text).toBe('A'.repeat(24))
    expect(formulaShown(list(names(`${'é'.repeat(24)}x`)), DOT).text).toBe(`${'é'.repeat(24)}…`)
  })

  it('shows through keptShownText as any kept result', () => {
    expect(keptShownText({ value: list(names('Ana', 'Rui', 'Eva', 'Ivo', 'Lia')) }, DOT)).toBe('Ana, Rui and 3 more')
  })
})

describe('keptShownText', () => {
  it('shows a kept result in a line of text: its value at the workspace’s marks, an error’s token, … while pending', () => {
    expect(keptShownText({ value: num(1234.5) }, COMMA)).toBe(`1${NNBSP}234,5`)
    expect(keptShownText({ value: fail('#REF!', 'cycle') }, DOT)).toBe('#REF!')
    expect(keptShownText({ pending: true }, DOT)).toBe('…')
  })
})
