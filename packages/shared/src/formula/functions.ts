// The essentials' sixteen functions (FX1, docs/plans/fx1-the-formula-language.md
// §6), each with its signature, which the picker and the signature hint
// read (FX3). Their rules are LibreOffice's defaults, held by the oracle;
// where Aleph differs on purpose, dates, which never show as serial numbers,
// and SUMIF's two lists, which must be of one length.

import type { FormulaSignature, FormulaTakes, FormulaValue } from '../types/formula.js'
import type { Arg, FormulaCall } from './call.js'
import { criterion } from './criteria.js'
import { approxAdd, readNumber, roundHalfAway } from './numbers.js'
import { bool, date, dayNumber, ERRORS, fromDayNumber, num, type ErrorValue } from './values.js'
import { present } from '../present'

/** One item of an argument: its value, and whether it was typed or computed rather than read through a link. */
interface Item {
  readonly v: FormulaValue
  readonly direct: boolean
}

function* itemsOf(arg: Arg): Generator<Item> {
  if (arg.kind === 'scalar') {
    yield { v: arg.v, direct: arg.direct }
    return
  }
  for (const v of arg.items) yield { v, direct: false }
}

/** Every item of every argument from `from`, in order, each argument where a value or a list is taken. */
function* allItems(call: FormulaCall, from = 0): Generator<Item> {
  for (let i = from; i < call.count; i++) {
    if (call.missing(i)) continue
    yield* itemsOf(call.either(i))
  }
}

/** A value read as a number where one is required; a date is no number. */
export function toNumber(v: FormulaValue, mark: '.' | ','): number | ErrorValue {
  switch (v.kind) {
    case 'number':
      return v.value
    case 'boolean':
      return v.value ? 1 : 0
    case 'empty':
      return 0
    case 'text': {
      const n = readNumber(v.value, mark)
      return n ?? ERRORS.notNumber
    }
    case 'date':
      return ERRORS.wrongType
    case 'error':
      return v
  }
}

/** A value read as a test: a boolean, a number other than 0, `TRUE` or `FALSE` as text. */
function toBoolean(v: FormulaValue): boolean | ErrorValue {
  switch (v.kind) {
    case 'boolean':
      return v.value
    case 'number':
      return v.value !== 0
    case 'empty':
      return false
    case 'text': {
      const u = v.value.toUpperCase()
      if (u === 'TRUE' || u === 'FALSE') return u === 'TRUE'
      return ERRORS.wrongType
    }
    case 'date':
      return ERRORS.wrongType
    case 'error':
      return v
  }
}

/**
 * The numbers `SUM` and `AVERAGE` add: numbers and booleans (1 and 0, as
 * LibreOffice counts them), a list's text, dates and empty items skipped;
 * typed text that isn't a number an error, a typed date too.
 */
function numbers(call: FormulaCall): number[] | ErrorValue {
  const out: number[] = []
  for (const { v, direct } of allItems(call)) {
    if (v.kind === 'error') return v
    if (v.kind === 'number' || v.kind === 'boolean') {
      out.push(v.kind === 'number' ? v.value : Number(v.value))
      continue
    }
    if (!direct) continue
    if (v.kind === 'date') return ERRORS.wrongType
    else if (v.kind === 'text') return ERRORS.notNumber
  }
  return out
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => approxAdd(a, b), 0)
}

/** What `MIN` and `MAX` read of one item: its number and whether it is a date; null for one they skip, an error for typed text. */
function extremeItem(v: FormulaValue, direct: boolean): { n: number; isDate: boolean } | ErrorValue | null {
  if (v.kind === 'number') return { n: v.value, isDate: false }
  if (v.kind === 'boolean') return { n: v.value ? 1 : 0, isDate: false }
  if (v.kind === 'date') return { n: dayNumber(v), isDate: true }
  return direct && v.kind === 'text' ? ERRORS.notNumber : null
}

/** `MIN` and `MAX`: over numbers, or over dates, giving a date; both kinds at once are an error. */
function extreme(call: FormulaCall, pick: (a: number, b: number) => boolean): FormulaValue {
  let best: number | null = null
  let dates: boolean | null = null
  let withTime = false
  for (const { v, direct } of allItems(call)) {
    if (v.kind === 'error') return v
    const item = extremeItem(v, direct)
    if (item === null) continue
    if ('kind' in item) return item
    const { n, isDate } = item
    if (dates !== null && dates !== isDate) return ERRORS.wrongType
    dates = isDate
    if (best === null || pick(n, best)) {
      best = n
      withTime = v.kind === 'date' && v.minutes !== undefined
    }
  }
  if (best === null) return num(0)
  return dates === true ? fromDayNumber(best, withTime) : num(best)
}

/** The items of argument `i` where a list is taken; an error stands for the whole list. */
function listItems(call: FormulaCall, i: number): readonly FormulaValue[] | ErrorValue {
  const arg = call.list(i)
  if (arg.kind === 'list') return arg.items
  return arg.v.kind === 'error' ? arg.v : [arg.v]
}

/** A SUMIF's or COUNTIF's list, its first argument, and the test its criterion, the second, makes; or the error either holds. */
function listTested(call: FormulaCall): { items: readonly FormulaValue[]; test: (item: FormulaValue) => boolean } | ErrorValue {
  const items = listItems(call, 0)
  if (!Array.isArray(items)) return items as ErrorValue
  const c = call.value(1).v
  if (c.kind === 'error') return c
  return { items, test: criterion(c, call.options.decimalMark) }
}

interface FormulaFunction extends FormulaSignature {
  run(call: FormulaCall): FormulaValue
}

/** A repeated argument, where a value or a list is taken, each item yielding `takes`. */
const repeat = (name: string, takes: FormulaTakes): FormulaSignature['args'][number] => ({ name, slot: 'either', takes, repeat: true })

const DEFINITIONS: readonly FormulaFunction[] = [
  {
    name: 'SUM',
    args: [repeat('number', 'number')],
    gives: 'number',
    run(call) {
      const values = numbers(call)
      return Array.isArray(values) ? num(sum(values)) : values
    },
  },
  {
    name: 'AVERAGE',
    args: [repeat('number', 'number')],
    gives: 'number',
    run(call) {
      const values = numbers(call)
      if (!Array.isArray(values)) return values
      if (values.length === 0) return ERRORS.divZero
      return num(sum(values) / values.length)
    },
  },
  {
    name: 'MIN',
    args: [repeat('number', 'number')],
    gives: 'value',
    run: (call) => extreme(call, (a, b) => a < b),
  },
  {
    name: 'MAX',
    args: [repeat('number', 'number')],
    gives: 'value',
    run: (call) => extreme(call, (a, b) => a > b),
  },
  {
    name: 'COUNT',
    args: [repeat('value', 'any')],
    gives: 'number',
    run(call) {
      let n = 0
      for (const { v, direct } of allItems(call)) {
        if (v.kind === 'number' || v.kind === 'date' || v.kind === 'boolean') n++
        else if (direct && v.kind === 'text' && readNumber(v.value, call.options.decimalMark) !== null) n++
      }
      return num(n)
    },
  },
  {
    name: 'COUNTA',
    args: [repeat('value', 'any')],
    gives: 'number',
    run(call) {
      let n = 0
      for (const { v } of allItems(call)) if (v.kind !== 'empty') n++
      return num(n)
    },
  },
  {
    name: 'ROUND',
    args: [
      { name: 'number', slot: 'value', takes: 'number' },
      { name: 'digits', slot: 'value', takes: 'number', optional: true },
    ],
    gives: 'number',
    run(call) {
      const n = toNumber(call.value(0).v, call.options.decimalMark)
      if (typeof n !== 'number') return n
      const d = call.count > 1 ? toNumber(call.value(1).v, call.options.decimalMark) : 0
      if (typeof d !== 'number') return d
      return num(roundHalfAway(n, d))
    },
  },
  {
    name: 'ABS',
    args: [{ name: 'number', slot: 'value', takes: 'number' }],
    gives: 'number',
    run(call) {
      const n = toNumber(call.value(0).v, call.options.decimalMark)
      return typeof n === 'number' ? num(Math.abs(n)) : n
    },
  },
  {
    name: 'IF',
    args: [
      { name: 'test', slot: 'value', takes: 'test' },
      { name: 'then', slot: 'value', takes: 'any' },
      { name: 'else', slot: 'value', takes: 'any', optional: true },
    ],
    gives: 'value',
    run(call) {
      const test = toBoolean(call.value(0).v)
      if (typeof test !== 'boolean') return test
      if (test) return call.value(1).v
      return call.count > 2 ? call.value(2).v : bool(false)
    },
  },
  {
    name: 'AND',
    args: [repeat('test', 'test')],
    gives: 'boolean',
    run: (call) => logical(call, true),
  },
  {
    name: 'OR',
    args: [repeat('test', 'test')],
    gives: 'boolean',
    run: (call) => logical(call, false),
  },
  {
    name: 'NOT',
    args: [{ name: 'test', slot: 'value', takes: 'test' }],
    gives: 'boolean',
    run(call) {
      const test = toBoolean(call.value(0).v)
      return typeof test === 'boolean' ? bool(!test) : test
    },
  },
  {
    name: 'IFERROR',
    args: [
      { name: 'value', slot: 'value', takes: 'any' },
      { name: 'fallback', slot: 'value', takes: 'any' },
    ],
    gives: 'value',
    run(call) {
      const v = call.value(0).v
      return v.kind === 'error' ? call.value(1).v : v
    },
  },
  {
    name: 'SUMIF',
    args: [
      { name: 'list', slot: 'list', takes: 'any' },
      { name: 'criterion', slot: 'value', takes: 'any' },
      { name: 'sum list', slot: 'list', takes: 'any', optional: true },
    ],
    gives: 'number',
    run(call) {
      const tested = listTested(call)
      if (!('items' in tested)) return tested
      const { items, test } = tested
      const summed = call.count > 2 && !call.missing(2) ? listItems(call, 2) : items
      if (!Array.isArray(summed)) return summed as ErrorValue
      if (summed.length !== items.length) return ERRORS.listsDiffer
      const values: number[] = []
      for (let i = 0; i < items.length; i++) {
        if (!test(present(items[i]))) continue
        const v = summed[i] as FormulaValue
        if (v.kind === 'error') return v
        if (v.kind === 'number') values.push(v.value)
      }
      return num(sum(values))
    },
  },
  {
    name: 'COUNTIF',
    args: [
      { name: 'list', slot: 'list', takes: 'any' },
      { name: 'criterion', slot: 'value', takes: 'any' },
    ],
    gives: 'number',
    run(call) {
      const tested = listTested(call)
      if (!('items' in tested)) return tested
      const { items, test } = tested
      let n = 0
      for (const item of items) if (test(item)) n++
      return num(n)
    },
  },
  {
    name: 'TODAY',
    args: [],
    gives: 'date',
    run: (call) => date(call.today()),
  },
]

/** `AND` (`all`) and `OR`: booleans and numbers; text and empty items in a list skipped, typed text an error. */
function logical(call: FormulaCall, all: boolean): FormulaValue {
  let seen = false
  let result = all
  for (const { v, direct } of allItems(call)) {
    if (v.kind === 'error') return v
    let b: boolean
    if (v.kind === 'boolean') b = v.value
    else if (v.kind === 'number') b = v.value !== 0
    else if (direct && (v.kind === 'text' || v.kind === 'date')) return ERRORS.wrongType
    else continue
    seen = true
    result = all ? result && b : result || b
  }
  return seen ? bool(result) : ERRORS.wrongType
}

/** The functions by name, in capitals. */
export const FORMULA_FUNCTIONS: ReadonlyMap<string, FormulaFunction> = new Map(DEFINITIONS.map((f) => [f.name, f]))

/** The signatures, for the picker and the signature hint (FX3). */
export const FORMULA_SIGNATURES: readonly FormulaSignature[] = DEFINITIONS.map(({ name, args, gives }) => ({ name, args, gives }))

/** How many arguments a function takes: at least, and at most (Infinity for a repeated one). */
export function arity(f: FormulaSignature): [number, number] {
  const min = f.args.filter((a) => a.optional !== true && a.repeat !== true).length + (f.args.some((a) => a.repeat === true) ? 1 : 0)
  const max = f.args.some((a) => a.repeat === true) ? Infinity : f.args.length
  return [min, max]
}
