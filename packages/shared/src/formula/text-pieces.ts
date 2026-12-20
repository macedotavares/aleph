// The text functions that cut a text (#1695 step 2): TEXTSPLIT and REGEXALL
// give a list of the pieces or matches, shown under the row as any list is
// (FX6); TEXTBEFORE and TEXTAFTER give the one piece on a side of a
// delimiter. Their rules are Excel's and LibreOffice's: an instance counts
// from 1, a negative one from the end, and a delimiter not found is `#N/A`.
// Where Aleph differs on purpose: nothing found by REGEXALL is an empty list
// (FX6, D6), since a list can be empty, and the patterns are JavaScript's
// (docs/spec.md §6.8).

import type { FormulaSignature, FormulaValue } from '../types/formula.js'
import type { Arg, FormulaCall } from './call.js'
import { toBoolean } from './coerce.js'
import type { ListFunction } from './list-functions.js'
import { listOf, scalar } from './spread.js'
import { compile, countOf, read, textOf, type TextFunction } from './text-functions.js'
import { ERRORS, text, type ErrorValue } from './values.js'

const isError = (x: unknown): x is ErrorValue => typeof x === 'object' && x !== null && !Array.isArray(x)

const arg = (name: string, takes: 'any' | 'number' | 'test', optional = false): FormulaSignature['args'][number] => ({
  name,
  slot: 'value',
  takes,
  ...(optional ? { optional: true as const } : {}),
})

/** Argument `i` as a test, `fallback` when it is left out; the error it holds, if any. */
function flag(call: FormulaCall, i: number, fallback: boolean): boolean | ErrorValue {
  return i >= call.count || call.missing(i) ? fallback : toBoolean(call.value(i).v)
}

/** A match mode, argument `i`: 0 tells upper and lower case apart (the default), 1 does not. */
function ignoresCase(call: FormulaCall, i: number): boolean | ErrorValue {
  const mode = countOf(call, i, 0, 0)
  if (isError(mode)) return mode
  return mode > 1 ? ERRORS.badCount : mode === 1
}

/** A delimiter written as a pattern that matches it as it stands. */
function literal(delimiter: string, ignoreCase: boolean): RegExp {
  return new RegExp(delimiter.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), ignoreCase ? 'giu' : 'gu')
}

/** `TEXTSPLIT(text; separator; [ignore empty]; [match mode])`: the pieces of a text between each separator, as a list. */
function textSplit(call: FormulaCall): Arg {
  const got = read<[string, string]>(textOf(call, 0), textOf(call, 1))
  if (isError(got)) return scalar(got)
  const skip = flag(call, 2, false)
  if (typeof skip !== 'boolean') return scalar(skip)
  const nocase = ignoresCase(call, 3)
  if (typeof nocase !== 'boolean') return scalar(nocase)
  const [s, separator] = got
  if (separator === '') return scalar(ERRORS.wrongType)
  const pieces = s.split(literal(separator, nocase))
  return listOf((skip ? pieces.filter((p) => p !== '') : pieces).map(text))
}

/** `REGEXALL(text; pattern; [flags])`: every match of a pattern, as a list; `i` as a flag ignores case. */
function regexAll(call: FormulaCall): Arg {
  const got = read<[string, string]>(textOf(call, 0), textOf(call, 1))
  if (isError(got)) return scalar(got)
  const flags = call.count > 2 && !call.missing(2) ? textOf(call, 2) : ''
  if (isError(flags)) return scalar(flags)
  if (!/^i?$/u.test(flags)) return scalar(ERRORS.badPattern)
  const re = compile(got[1], `g${flags}`)
  if (re === null) return scalar(ERRORS.badPattern)
  return listOf([...got[0].matchAll(re)].map((m) => text(m[0])))
}

/** Where the `instance`th delimiter stands in a text, counted from the end when negative; null when there are fewer. */
function delimiterAt(s: string, delimiter: string, instance: number, ignoreCase: boolean): { start: number; end: number } | null {
  if (delimiter === '') return instance > 0 ? { start: 0, end: 0 } : { start: s.length, end: s.length }
  const found = [...s.matchAll(literal(delimiter, ignoreCase))].map((m) => ({ start: m.index, end: m.index + m[0].length }))
  return (instance > 0 ? found[instance - 1] : found[found.length + instance]) ?? null
}

/** TEXTBEFORE or TEXTAFTER: the part of a text on one side of its `instance`th delimiter. */
function side(name: string, part: (s: string, at: { start: number; end: number }) => string): TextFunction {
  return {
    name,
    args: [arg('text', 'any'), arg('delimiter', 'any'), arg('instance', 'number', true), arg('match mode', 'number', true)],
    gives: 'text',
    run(call): FormulaValue {
      const got = read<[string, string]>(textOf(call, 0), textOf(call, 1))
      const instance = countOf(call, 2, Number.MIN_SAFE_INTEGER, 1)
      const nocase = ignoresCase(call, 3)
      if (isError(got)) return got
      if (isError(instance)) return instance
      if (typeof nocase !== 'boolean') return nocase
      if (instance === 0) return ERRORS.badCount
      const at = delimiterAt(got[0], got[1], instance, nocase)
      return at === null ? ERRORS.noMatch : text(part(got[0], at))
    },
  }
}

/** The text functions that give a list. */
export const TEXT_LIST_FUNCTIONS: readonly ListFunction[] = [
  {
    name: 'TEXTSPLIT',
    args: [arg('text', 'any'), arg('separator', 'any'), arg('ignore empty', 'test', true), arg('match mode', 'number', true)],
    gives: 'list',
    list: textSplit,
  },
  { name: 'REGEXALL', args: [arg('text', 'any'), arg('pattern', 'any'), arg('flags', 'any', true)], gives: 'list', list: regexAll },
]

/** The text functions that give the piece on a side of a delimiter. */
export const TEXT_PIECE_FUNCTIONS: readonly TextFunction[] = [
  side('TEXTBEFORE', (s, at) => s.slice(0, at.start)),
  side('TEXTAFTER', (s, at) => s.slice(at.end)),
]
