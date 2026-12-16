import { describe, expect, it } from 'vitest'
import { date, fail, num } from './values.js'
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

describe('keptShownText', () => {
  it('shows a kept result in a line of text: its value at the workspace’s marks, an error’s token, … while pending', () => {
    expect(keptShownText({ value: num(1234.5) }, COMMA)).toBe(`1${NNBSP}234,5`)
    expect(keptShownText({ value: fail('#REF!', 'cycle') }, DOT)).toBe('#REF!')
    expect(keptShownText({ pending: true }, DOT)).toBe('…')
  })
})
