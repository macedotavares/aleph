import { describe, expect, it } from 'vitest'
import type { FormulaSignature, FormulaSignaturePart } from '../types/formula.js'
import { FORMULA_SIGNATURES } from './functions.js'
import { signatureParts } from './signature-parts.js'

function sig(name: string): FormulaSignature {
  const f = FORMULA_SIGNATURES.find((s) => s.name === name)
  if (f === undefined) throw new Error(`${name} is missing`)
  return f
}

const joined = (parts: readonly FormulaSignaturePart[]): string => parts.map((p) => p.text).join('')
const current = (parts: readonly FormulaSignaturePart[]): string[] => parts.filter((p) => p.current === true).map((p) => p.text)

describe('signatureParts', () => {
  it('writes a repeated argument once, followed by the separator and …', () => {
    expect(joined(signatureParts(sig('SUM'), 0, ';'))).toBe('SUM(number; …)')
    expect(joined(signatureParts(sig('SUM'), 0, ','))).toBe('SUM(number, …)')
  })

  it('writes an optional argument in brackets and marks it', () => {
    const parts = signatureParts(sig('IF'), 2, ';')
    expect(joined(parts)).toBe('IF(test; then; [else])')
    expect(current(parts)).toEqual(['[else]'])
  })

  it('marks the first argument at the start', () => {
    expect(current(signatureParts(sig('IF'), 0, ';'))).toEqual(['test'])
  })

  it('marks a repeated argument at every index from its own', () => {
    expect(current(signatureParts(sig('SUM'), 4, ';'))).toEqual(['number'])
  })

  it('writes repeated arguments side by side once, followed by one …, and marks each in its turn (FX6)', () => {
    expect(joined(signatureParts(sig('SORTBY'), 0, ';'))).toBe('SORTBY(list; by; [order]; …)')
    expect([0, 1, 2, 3, 4].map((arg) => current(signatureParts(sig('SORTBY'), arg, ';')))).toEqual([['list'], ['by'], ['[order]'], ['by'], ['[order]']])
    expect(joined(signatureParts(sig('FILTER'), 1, ','))).toBe('FILTER(list, test, [fallback])')
    expect(joined(signatureParts(sig('UNIQUE'), 1, ';'))).toBe('UNIQUE(list; [by column]; [once])')
  })

  it('writes LET’s pairs once and its calculation after them, marked where the call may end (FX6)', () => {
    expect(joined(signatureParts(sig('LET'), 0, ';'))).toBe('LET(name; value; …; calculation)')
    expect([0, 1, 2, 3, 4].map((arg) => current(signatureParts(sig('LET'), arg, ';')))).toEqual([
      ['name'],
      ['value'],
      ['calculation'],
      ['value'],
      ['calculation'],
    ])
    expect(current(signatureParts(sig('LET'), -1, ';'))).toEqual([])
  })

  it('writes empty parentheses for a function with no argument', () => {
    expect(joined(signatureParts(sig('TODAY'), 0, ';'))).toBe('TODAY()')
    expect(current(signatureParts(sig('TODAY'), 0, ';'))).toEqual([])
  })

  it('marks none past the last argument', () => {
    const parts = signatureParts(sig('ROUND'), 5, ';')
    expect(joined(parts)).toBe('ROUND(number; [digits])')
    expect(current(parts)).toEqual([])
  })

  it('tells the arguments from the rest', () => {
    const parts = signatureParts(sig('SUMIF'), 1, ',')
    expect(parts.filter((p) => p.arg === true).map((p) => p.text)).toEqual(['list', 'criterion', '[sum list]'])
  })
})
