// The text functions (#1695, docs/plans/fx1-the-formula-language.md §6):
// length and pieces, case, joining, finding and replacing, patterns, and
// text to and from numbers and dates. Their rules are LibreOffice's: counts
// are UTF-16 units, as its strings are; SEARCH takes `*`, `?` and `~`; a
// pattern is JavaScript's, which differs from LibreOffice's ICU (docs/spec.md
// §6.8). A text is any value written as `&` writes it.

import type { FormulaSignature, FormulaValue } from '../types/formula.js'
import type { Arg, FormulaCall } from './call.js'
import { toBoolean, toNumber } from './coerce.js'
import { wildcardSource } from './criteria.js'
import { readNumber } from './numbers.js'
import { formatText } from './text-format.js'
import { bool, ERRORS, num, readDay, text, toText, type ErrorValue } from './values.js'

/** A function: its signature, and what it works out of a call. */
export interface TextFunction extends FormulaSignature {
  run(call: FormulaCall): FormulaValue
}

/** The longest text REPT makes: a row's text no one reads past. */
const LONGEST = 100_000

const isError = (x: unknown): x is ErrorValue => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Argument `i` written as text; the error it holds, if any. */
export function textOf(call: FormulaCall, i: number): string | ErrorValue {
  const v = call.value(i).v
  return v.kind === 'error' ? v : toText(v, call.options.decimalMark)
}

/** Argument `i` as a whole number, cut toward zero, `least` or more; `fallback` when it is left out. */
export function countOf(call: FormulaCall, i: number, least: number, fallback: number): number | ErrorValue {
  if (i >= call.count || call.missing(i)) return fallback
  const n = toNumber(call.value(i).v, call.options.decimalMark)
  if (isError(n)) return n
  const whole = Math.trunc(n)
  return whole < least ? ERRORS.badCount : whole
}

/** Arguments `from` on as texts, a list's items among them; empty ones left out when `skipEmpty`; the first error, if any. */
function textsFrom(call: FormulaCall, from: number, skipEmpty: boolean): string[] | ErrorValue {
  const out: string[] = []
  for (let i = from; i < call.count; i++) {
    if (call.missing(i)) continue
    const arg: Arg = call.either(i)
    const items = arg.kind === 'scalar' ? [arg.v] : arg.items
    for (const v of items) {
      if (v.kind === 'error') return v
      const t = toText(v, call.options.decimalMark)
      if (!(skipEmpty && t === '')) out.push(t)
    }
  }
  return out
}

/** Several texts and counts read from a call's first arguments, as a function reads them; the first error, if any. */
export function read<T extends readonly unknown[]>(...parts: { [K in keyof T]: T[K] | ErrorValue }): T | ErrorValue {
  for (const p of parts) if (isError(p)) return p
  return parts as T
}

const t = (name: string, optional = false): FormulaSignature['args'][number] => ({
  name,
  slot: 'value',
  takes: 'any',
  ...(optional ? { optional: true as const } : {}),
})
const n = (name: string, optional = false): FormulaSignature['args'][number] => ({
  name,
  slot: 'value',
  takes: 'number',
  ...(optional ? { optional: true as const } : {}),
})

/** A function of one text. */
function ofText(name: string, gives: FormulaSignature['gives'], f: (s: string) => FormulaValue): TextFunction {
  return {
    name,
    args: [t('text')],
    gives,
    run(call) {
      const s = textOf(call, 0)
      return isError(s) ? s : f(s)
    },
  }
}

/** LEFT or RIGHT: `cut` takes the first or the last `count` characters of a text, 1 by default. */
function ends(name: string, cut: (s: string, count: number) => string): TextFunction {
  return {
    name,
    args: [t('text'), n('count', true)],
    gives: 'text',
    run(call) {
      const got = read<[string, number]>(textOf(call, 0), countOf(call, 1, 0, 1))
      return isError(got) ? got : text(cut(got[0], got[1]))
    },
  }
}

/** The one-based place of `needle` in `within` from `start`, by `find`; an error where it isn't there. */
function where(call: FormulaCall, find: (needle: string, within: string, from: number) => number): FormulaValue {
  const got = read<[string, string, number]>(textOf(call, 0), textOf(call, 1), countOf(call, 2, 1, 1))
  if (isError(got)) return got
  const [needle, within, start] = got
  if (start > within.length + 1) return ERRORS.badCount
  const at = find(needle, within, start - 1)
  return at < 0 ? ERRORS.notFound : num(at + 1)
}

function search(needle: string, within: string, from: number): number {
  const source = wildcardSource(needle)
  const re = new RegExp(source ?? needle.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'gisu')
  re.lastIndex = from
  return re.exec(within)?.index ?? -1
}

/** The start of the `nth` (1-based) occurrence of `old` in `s`, occurrences not overlapping; -1 when there are fewer. */
function nthIndex(s: string, old: string, nth: number): number {
  let at = -1
  let from = 0
  for (let k = 0; k < nth; k++) {
    at = s.indexOf(old, from)
    if (at < 0) return -1
    from = at + old.length
  }
  return at
}

function proper(s: string): string {
  return s.replace(/\p{L}+/gu, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
}

/** VALUE: a number as it is, text read as a number (a trailing `%` divides by 100) or as a day. */
function valueOf(v: FormulaValue, mark: '.' | ','): FormulaValue {
  if (v.kind === 'number' || v.kind === 'date') return v
  if (v.kind === 'text') {
    const day = readDay(v.value)
    if (day !== null) return day
    const percent = /^(.*\S)\s*%\s*$/su.exec(v.value)
    const k = readNumber(percent?.[1] ?? v.value, mark)
    return k === null ? ERRORS.notNumber : num(percent === null ? k : k / 100)
  }
  const k = toNumber(v, mark)
  return isError(k) ? k : num(k)
}

/** A replacement's `$0` to `$9` filled from a match, `$$` a dollar sign. */
function expand(template: string, m: RegExpMatchArray): string {
  return template.replace(/\$([0-9$])/gu, (_, c: string) => (c === '$' ? '$' : (m[Number(c)] ?? '')))
}

/** A pattern compiled with `flags`: with the Unicode flag, and without it where the pattern uses an escape only the older syntax allows. */
export function compile(pattern: string, flags: string): RegExp | null {
  for (const f of [flags + 'u', flags]) {
    try {
      return new RegExp(pattern, f)
    } catch {
      // why: a pattern only the older syntax reads fails with the Unicode flag; the next flags are tried
    }
  }
  return null
}

/** REGEX's fourth argument: a count of the match to use (negative from the end), or flags `g` and `i`. */
function regexOption(call: FormulaCall): { nth: number; flags: string } | ErrorValue {
  if (call.count < 4 || call.missing(3)) return { nth: 1, flags: '' }
  const v = call.value(3).v
  if (v.kind === 'error') return v
  if (v.kind === 'number') return v.value === 0 || !Number.isInteger(v.value) ? ERRORS.badCount : { nth: v.value, flags: '' }
  if (v.kind !== 'text' || !/^[gi]*$/u.test(v.value)) return ERRORS.badPattern
  return { nth: 1, flags: v.value }
}

function regex(call: FormulaCall): FormulaValue {
  const got = read<[string, string]>(textOf(call, 0), textOf(call, 1))
  if (isError(got)) return got
  const [s, pattern] = got
  const replacement = call.count > 2 && !call.missing(2) ? textOf(call, 2) : null
  if (isError(replacement)) return replacement
  const option = regexOption(call)
  if ('kind' in option) return option
  const re = compile(pattern, [...new Set(`g${option.flags}`.replace(/[^gi]/gu, ''))].join(''))
  if (re === null) return ERRORS.badPattern
  const matches = [...s.matchAll(re)]
  const at = option.nth > 0 ? option.nth - 1 : matches.length + option.nth
  if (replacement === null) {
    const m = matches[at]
    return m === undefined || at < 0 ? ERRORS.noMatch : text(m[0])
  }
  const chosen = option.flags.includes('g') ? matches : at >= 0 && matches[at] !== undefined ? [matches[at]] : []
  let out = ''
  let end = 0
  for (const m of chosen) {
    const from = m.index
    out += s.slice(end, from) + expand(replacement, m)
    end = from + m[0].length
  }
  return text(out + s.slice(end))
}

export const TEXT_FUNCTIONS: readonly TextFunction[] = [
  ofText('LEN', 'number', (s) => num(s.length)),
  ends('LEFT', (s, n) => s.slice(0, n)),
  ends('RIGHT', (s, n) => (n === 0 ? '' : s.slice(-n))),
  {
    name: 'MID',
    args: [t('text'), n('start'), n('count')],
    gives: 'text',
    run(call) {
      const got = read<[string, number, number]>(textOf(call, 0), countOf(call, 1, 1, 1), countOf(call, 2, 0, 0))
      return isError(got) ? got : text(got[0].slice(got[1] - 1, got[1] - 1 + got[2]))
    },
  },
  ofText('UPPER', 'text', (s) => text(s.toUpperCase())),
  ofText('LOWER', 'text', (s) => text(s.toLowerCase())),
  ofText('PROPER', 'text', (s) => text(proper(s))),
  ofText('TRIM', 'text', (s) => text(s.replace(/^ +| +$/gu, '').replace(/ {2,}/gu, ' '))),
  {
    name: 'CONCAT',
    args: [{ name: 'text', slot: 'either', takes: 'any', repeat: true }],
    gives: 'text',
    run(call) {
      const parts = textsFrom(call, 0, false)
      return isError(parts) ? parts : text(parts.join(''))
    },
  },
  {
    name: 'TEXTJOIN',
    args: [t('separator'), { name: 'skip empty', slot: 'value', takes: 'test' }, { name: 'text', slot: 'either', takes: 'any', repeat: true }],
    gives: 'text',
    run(call) {
      const separator = textOf(call, 0)
      const skip = toBoolean(call.value(1).v)
      if (isError(separator)) return separator
      if (typeof skip !== 'boolean') return skip
      const parts = textsFrom(call, 2, skip)
      return isError(parts) ? parts : text(parts.join(separator))
    },
  },
  {
    name: 'FIND',
    args: [t('find'), t('within'), n('start', true)],
    gives: 'number',
    run: (call) => where(call, (needle, within, from) => within.indexOf(needle, from)),
  },
  {
    name: 'SEARCH',
    args: [t('find'), t('within'), n('start', true)],
    gives: 'number',
    run: (call) => where(call, search),
  },
  {
    name: 'SUBSTITUTE',
    args: [t('text'), t('old'), t('new'), n('occurrence', true)],
    gives: 'text',
    run(call) {
      const got = read<[string, string, string]>(textOf(call, 0), textOf(call, 1), textOf(call, 2))
      const nth = countOf(call, 3, 1, 0)
      if (isError(got)) return got
      if (isError(nth)) return nth
      const [s, old, next] = got
      if (old === '') return text(s)
      if (nth === 0) return text(s.split(old).join(next))
      const at = nthIndex(s, old, nth)
      return text(at < 0 ? s : s.slice(0, at) + next + s.slice(at + old.length))
    },
  },
  {
    name: 'REPLACE',
    args: [t('text'), n('start'), n('count'), t('new')],
    gives: 'text',
    run(call) {
      const got = read<[string, number, number, string]>(textOf(call, 0), countOf(call, 1, 1, 1), countOf(call, 2, 0, 0), textOf(call, 3))
      return isError(got) ? got : text(got[0].slice(0, got[1] - 1) + got[3] + got[0].slice(got[1] - 1 + got[2]))
    },
  },
  {
    name: 'EXACT',
    args: [t('first'), t('second')],
    gives: 'boolean',
    run(call) {
      const got = read<[string, string]>(textOf(call, 0), textOf(call, 1))
      return isError(got) ? got : bool(got[0] === got[1])
    },
  },
  {
    name: 'REPT',
    args: [t('text'), n('times')],
    gives: 'text',
    run(call) {
      const got = read<[string, number]>(textOf(call, 0), countOf(call, 1, 0, 0))
      if (isError(got)) return got
      return got[0].length * got[1] > LONGEST ? ERRORS.tooLong : text(got[0].repeat(got[1]))
    },
  },
  {
    name: 'TEXT',
    args: [t('value'), t('format')],
    gives: 'text',
    run(call) {
      const format = textOf(call, 1)
      const v = call.value(0).v
      if (isError(format)) return format
      const written = formatText(v, format, call.options.decimalMark)
      return isError(written) ? written : text(written)
    },
  },
  {
    name: 'VALUE',
    args: [t('text')],
    gives: 'value',
    run: (call) => valueOf(call.value(0).v, call.options.decimalMark),
  },
  {
    name: 'REGEX',
    args: [t('text'), t('pattern'), t('replacement', true), t('flags or occurrence', true)],
    gives: 'text',
    run: regex,
  },
]
