// The essentials' sixteen functions (FX1, docs/plans/fx1-the-formula-language.md
// §6), each with its signature, which the picker and the signature hint
// read (FX3). Their rules are LibreOffice's defaults, held by the oracle;
// where Aleph differs on purpose, dates, which never show as serial numbers,
// and SUMIF's two lists, which must be of one length.

import type { FormulaNumbers, FormulaSignature, FormulaTakes, FormulaValue } from '../types/formula.js'
import type { Arg, FormulaCall } from './call.js'
import { toBoolean, toNumber } from './coerce.js'
import { criterion } from './criteria.js'
import { approxAdd, readNumber, roundHalfAway } from './numbers.js'
import { bool, date, dayNumber, ERRORS, fromDayNumber, num, type ErrorValue } from './values.js'
import { LET_SIGNATURE, LIST_FUNCTIONS, type ListFunction } from './list-functions.js'
import { TEXT_FUNCTIONS } from './text-functions.js'
import { TEXT_LIST_FUNCTIONS, TEXT_PIECE_FUNCTIONS } from './text-pieces.js'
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

/** Each argument given, where a value or a list is taken, and its column's numbers when it is a list's rows, or a field across them, of numbers and text alone (FX4). */
function* argsOf(call: FormulaCall): Generator<{ arg: Arg; kept: FormulaNumbers | null }> {
  for (let i = 0; i < call.count; i++) {
    if (call.missing(i)) continue
    const arg = call.either(i)
    yield { arg, kept: arg.kind === 'list' ? (arg.column?.numbers() ?? null) : null }
  }
}

/** One argument's numbers added into `acc`, as SUM and AVERAGE add them; the error it holds, if any. */
function addNumbers(arg: Arg, acc: { sum: number; count: number }): ErrorValue | null {
  for (const { v, direct } of itemsOf(arg)) {
    if (v.kind === 'error') return v
    if (v.kind === 'number' || v.kind === 'boolean') {
      acc.sum = approxAdd(acc.sum, v.kind === 'number' ? v.value : Number(v.value))
      acc.count++
    } else if (direct && v.kind === 'date') return ERRORS.wrongType
    else if (direct && v.kind === 'text') return ERRORS.notNumber
  }
  return null
}

/**
 * What `SUM` and `AVERAGE` add: numbers and booleans (1 and 0, as
 * LibreOffice counts them), a list's text, dates and empty items skipped;
 * typed text that isn't a number an error, a typed date too. Added in order,
 * a column's numbers as one (their sum is added in their order).
 */
function numbers(call: FormulaCall): { sum: number; count: number } | ErrorValue {
  const acc = { sum: 0, count: 0 }
  for (const { arg, kept } of argsOf(call)) {
    if (kept === null) {
      const error = addNumbers(arg, acc)
      if (error !== null) return error
    } else {
      acc.sum = approxAdd(acc.sum, kept.sum)
      acc.count += kept.count
    }
  }
  return acc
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

/** What `MIN` and `MAX` hold so far: the best number, whether they read dates, and whether the best date has a time. */
interface Extreme {
  best: number | null
  dates: boolean | null
  withTime: boolean
  readonly pick: (a: number, b: number) => boolean
}

/** One item taken into `e`; the error it makes, if any. */
function takeExtreme(e: Extreme, v: FormulaValue, direct: boolean): ErrorValue | null {
  if (v.kind === 'error') return v
  const item = extremeItem(v, direct)
  if (item === null) return null
  if ('kind' in item) return item
  if (e.dates !== null && e.dates !== item.isDate) return ERRORS.wrongType
  e.dates = item.isDate
  if (e.best === null || e.pick(item.n, e.best)) {
    e.best = item.n
    e.withTime = v.kind === 'date' && v.minutes !== undefined
  }
  return null
}

/** Every item of one argument taken into `e`; the first error, if any. */
function takeAll(e: Extreme, arg: Arg): ErrorValue | null {
  for (const { v, direct } of itemsOf(arg)) {
    const error = takeExtreme(e, v, direct)
    if (error !== null) return error
  }
  return null
}

/** `MIN` and `MAX`: over numbers, or over dates, giving a date; both kinds at once are an error. */
function extreme(call: FormulaCall, which: 'min' | 'max'): FormulaValue {
  const e: Extreme = { best: null, dates: null, withTime: false, pick: which === 'min' ? (a, b) => a < b : (a, b) => a > b }
  for (const { arg, kept } of argsOf(call)) {
    const error = kept === null ? takeAll(e, arg) : kept.count > 0 ? takeExtreme(e, num(which === 'min' ? kept.min : kept.max), false) : null
    if (error !== null) return error
  }
  if (e.best === null) return num(0)
  return e.dates === true ? fromDayNumber(e.best, e.withTime) : num(e.best)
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

/** A function that gives one value: run once, or once per item when it is given a list where it takes one value (FX6, D4). */
interface ValueFunction extends FormulaSignature {
  run(call: FormulaCall): FormulaValue
}

/** A function as the evaluator calls it: one that gives a value has `run`, one that gives a list has `list` (`list-functions.ts`). */
type FormulaFunction = ValueFunction | ListFunction

/** A repeated argument, where a value or a list is taken, each item yielding `takes`. */
const repeat = (name: string, takes: FormulaTakes): FormulaSignature['args'][number] => ({ name, slot: 'either', takes, repeat: true })

const DEFINITIONS: readonly ValueFunction[] = [
  {
    name: 'SUM',
    args: [repeat('number', 'number')],
    gives: 'number',
    run(call) {
      const values = numbers(call)
      return 'sum' in values ? num(values.sum) : values
    },
  },
  {
    name: 'AVERAGE',
    args: [repeat('number', 'number')],
    gives: 'number',
    run(call) {
      const values = numbers(call)
      if (!('sum' in values)) return values
      if (values.count === 0) return ERRORS.divZero
      return num(values.sum / values.count)
    },
  },
  {
    name: 'MIN',
    args: [repeat('number', 'number')],
    gives: 'value',
    run: (call) => extreme(call, 'min'),
  },
  {
    name: 'MAX',
    args: [repeat('number', 'number')],
    gives: 'value',
    run: (call) => extreme(call, 'max'),
  },
  {
    name: 'COUNT',
    args: [repeat('value', 'any')],
    gives: 'number',
    run(call) {
      let n = 0
      const counts = (v: FormulaValue, direct: boolean) =>
        v.kind === 'number' ||
        v.kind === 'date' ||
        v.kind === 'boolean' ||
        (direct && v.kind === 'text' && readNumber(v.value, call.options.decimalMark) !== null)
      for (const { arg, kept } of argsOf(call)) {
        if (kept !== null) n += kept.count
        else for (const { v, direct } of itemsOf(arg)) if (counts(v, direct)) n++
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
      for (const { arg, kept } of argsOf(call)) {
        if (kept !== null) n += kept.count + kept.texts
        else for (const { v } of itemsOf(arg)) if (v.kind !== 'empty') n++
      }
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
  ...TEXT_FUNCTIONS,
  ...TEXT_PIECE_FUNCTIONS,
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

/** The functions by name, in capitals: those that give a value, then those that give a list (FX6). */
export const FORMULA_FUNCTIONS: ReadonlyMap<string, FormulaFunction> = new Map(
  [...DEFINITIONS, ...LIST_FUNCTIONS, ...TEXT_LIST_FUNCTIONS].map((f) => [f.name, f]),
)

/**
 * ANCESTOR's signature (#1576): the picker offers it with the functions and
 * the hint shows it, though it is parsed as a reference (`parse.ts`), so it
 * has no `run`. Its argument is a count of levels or a tag.
 */
const ANCESTOR_SIGNATURE: FormulaSignature = { name: 'ANCESTOR', args: [{ name: 'levels or tag', slot: 'value', takes: 'level' }], gives: 'value' }

/** The signatures, for the picker and the signature hint (FX3); ANCESTOR's and LET's among them, which are parsed and have no function. */
export const FORMULA_SIGNATURES: readonly FormulaSignature[] = [
  ...[...FORMULA_FUNCTIONS.values()].map(({ name, args, gives }) => ({ name, args, gives })),
  ANCESTOR_SIGNATURE,
  LET_SIGNATURE,
]

/** The signatures by name, in capitals: what a call's arguments take, for the caret's place. */
export const FORMULA_SIGNATURE_OF: ReadonlyMap<string, FormulaSignature> = new Map(FORMULA_SIGNATURES.map((f) => [f.name, f]))

/**
 * Which of a function's arguments a call's argument `index` is, by its place
 * in `args`; -1 past the last. A repeated argument covers every index from
 * its own, and repeated arguments side by side take turns (SORTBY's `by;
 * [order]`). An argument after them (LET's calculation) is what each turn
 * after the first starts with, since the call may end there.
 */
export function argumentAt(f: FormulaSignature, index: number): number {
  const first = f.args.findIndex((a) => a.repeat === true)
  if (index < 0) return -1
  if (first < 0 || index < first) return index < f.args.length ? index : -1
  let size = 1
  while (f.args[first + size]?.repeat === true) size++
  const turn = (index - first) % size
  const after = first + size
  return turn === 0 && index > first && after < f.args.length ? after : first + turn
}

/** How many arguments a function takes: at least, and at most (Infinity for a repeated one). */
export function arity(f: FormulaSignature): [number, number] {
  const min = f.args.filter((a) => a.optional !== true && a.repeat !== true).length + (f.args.some((a) => a.repeat === true) ? 1 : 0)
  const max = f.args.some((a) => a.repeat === true) ? Infinity : f.args.length
  return [min, max]
}
