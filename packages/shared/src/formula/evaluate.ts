// A formula evaluated (FX1, docs/plans/fx1-the-formula-language.md §4).
//
// Every argument is evaluated in its slot: one value, a list, or either.
// A link yields its node's value where a value is taken and its rows where
// a list is; where either is, a node that is plain text stands for its rows
// (`SUM([[Expenses]])`) and any other for its value (`SUM([[Rent]])`).
// Every list leaves the formula's own node out, so a formula never sums
// itself. Each evaluation says what it read, for FX2 to run it again when a
// write changes any of it.

import type {
  FormulaColumn,
  FormulaNode,
  FormulaOptions,
  FormulaReads,
  FormulaRow,
  FormulaValue,
  FormulaWorld,
  ParsedFormula,
} from '../types/formula.js'
import type { Arg, FormulaCall, Scalar } from './call.js'
import { arity, FORMULA_FUNCTIONS, toNumber } from './functions.js'
import { approxAdd, approxSub } from './numbers.js'
import { parseFormula } from './parse.js'
import {
  bool,
  compareValues,
  dayNumber,
  EMPTY,
  ERRORS,
  fromDayNumber,
  holds,
  num,
  text,
  toText,
  type ErrorValue,
} from './values.js'

type FieldNode = Extract<FormulaNode, { kind: 'field' }>
type BinaryNode = Extract<FormulaNode, { kind: 'binary' }>
const MISSING: FormulaNode = { kind: 'missing', from: 0, to: 0 }

function scalar(v: FormulaValue, direct = true): Scalar {
  return { kind: 'scalar', v, direct }
}

/** A column as a list: its items made only when a function reads them one by one. */
function columnList(column: FormulaColumn): Arg {
  let items: FormulaValue[] | null = null
  return {
    kind: 'list',
    column,
    get items(): readonly FormulaValue[] {
      items ??= Array.from({ length: column.length }, (_, i) => column.at(i))
      return items
    },
  }
}

class Evaluation {
  readonly values = new Set<string>()
  readonly rows = new Set<string>()
  above = false
  readonly fields = new Set<string>()
  readonly fieldsAcross = new Set<string>()
  clock = false

  constructor(
    private readonly world: FormulaWorld,
    private readonly options: FormulaOptions,
  ) {}

  /** A node where one value is taken. */
  value(node: FormulaNode): Scalar {
    switch (node.kind) {
      case 'number':
        return scalar(num(node.value))
      case 'text':
        return scalar(text(node.value))
      case 'boolean':
        return scalar(bool(node.value))
      case 'missing':
        return scalar(EMPTY)
      case 'name':
        return scalar(ERRORS.name)
      case 'other-link':
        return scalar(ERRORS.notBlock)
      case 'link':
        return this.linked(node.link.id)
      case 'word':
        return scalar(node.word === 'THIS' ? ERRORS.cycle : ERRORS.listAsValue)
      case 'field':
        return this.fieldValue(node)
      case 'field-name':
        return scalar(ERRORS.unknownField)
      case 'call':
        return scalar(this.call(node.name, node.args))
      case 'unary': {
        const a = this.value(node.arg)
        if (node.op === '+' || a.v.kind === 'error') return a
        if (a.v.kind === 'date') return scalar(ERRORS.wrongType)
        const n = this.number(a)
        return scalar(typeof n === 'number' ? num(-n) : n)
      }
      case 'percent': {
        const a = this.value(node.arg)
        if (a.v.kind === 'date') return scalar(ERRORS.wrongType)
        const n = this.number(a)
        return scalar(typeof n === 'number' ? num(n / 100) : n)
      }
      case 'binary':
        return scalar(this.binary(node))
    }
  }

  /** A node where a list is taken: a link's rows, `CHILDREN`, `ABOVE`, a field across them; any other a value. */
  list(node: FormulaNode): Arg {
    if (node.kind === 'link') {
      if (this.world.across !== undefined) return this.across(node.link.id, null)
      const ids = this.rowsOf(node.link.id)
      return 'code' in ids ? scalar(ids) : { kind: 'list', items: ids.map((id) => this.world.value(id)) }
    }
    if (node.kind === 'word') {
      if (node.word === 'THIS') return scalar(ERRORS.cycle)
      if (this.world.across !== undefined) return this.across(node.word === 'CHILDREN' ? this.world.self : null, null)
      const ids = node.word === 'CHILDREN' ? this.rowsOf(this.world.self) : this.aboveRows()
      return 'code' in ids ? scalar(ids) : { kind: 'list', items: ids.map((id) => this.world.value(id)) }
    }
    if (node.kind === 'field') {
      const of = node.of
      if (of.kind === 'word' && of.word === 'THIS') return this.fieldValue(node)
      if (this.world.across !== undefined) return this.across(of.kind === 'link' ? of.link.id : of.word === 'CHILDREN' ? this.world.self : null, node.field.id)
      const ids =
        of.kind === 'link' ? this.rowsOf(of.link.id) : of.word === 'CHILDREN' ? this.rowsOf(this.world.self) : this.aboveRows()
      if ('code' in ids) return scalar(ids)
      this.fieldsAcross.add(node.field.id)
      return { kind: 'list', items: ids.map((id) => this.world.field(id, node.field.id)) }
    }
    return this.value(node)
  }

  /** A node where a value or a list is taken. */
  either(node: FormulaNode): Arg {
    if (node.kind === 'link') return this.standsForRows(node.link.id) ? this.list(node) : this.linked(node.link.id)
    if (node.kind === 'word') return this.list(node)
    if (node.kind === 'field') {
      const of = node.of
      if (of.kind === 'word') return of.word === 'THIS' ? this.fieldValue(node) : this.list(node)
      return this.standsForRows(of.link.id) ? this.list(node) : this.fieldValue(node)
    }
    return this.value(node)
  }

  call(name: string, args: readonly FormulaNode[]): FormulaValue {
    const f = FORMULA_FUNCTIONS.get(name.toUpperCase())
    if (f === undefined) return ERRORS.name
    const [min, max] = arity(f)
    if (args.length < min || args.length > max) return ERRORS.arguments
    const arg = (i: number): FormulaNode => args[i] ?? MISSING
    const call: FormulaCall = {
      count: args.length,
      missing: (i) => arg(i).kind === 'missing',
      value: (i) => this.value(arg(i)),
      list: (i) => this.list(arg(i)),
      either: (i) => this.either(arg(i)),
      today: () => {
        this.clock = true
        return this.world.today
      },
      options: this.options,
    }
    return f.run(call)
  }

  private linked(id: string): Scalar {
    this.values.add(id)
    return { kind: 'scalar', v: this.world.value(id), direct: false, from: id }
  }

  /** Whether a link where either is taken stands for its node's rows: the node is plain text, not a formula. */
  private standsForRows(id: string): boolean {
    this.values.add(id)
    const v = this.world.value(id)
    return (v.kind === 'text' || v.kind === 'empty') && !this.world.isFormula(id)
  }

  private fieldValue(node: FieldNode): Scalar {
    const of = node.of
    if (of.kind === 'word' && of.word !== 'THIS') return scalar(ERRORS.listAsValue)
    const owner = of.kind === 'word' ? this.world.self : of.link.id
    this.fields.add(`${owner} ${node.field.id}`)
    return scalar(this.world.field(owner, node.field.id), false)
  }

  /** A list's rows read at once, as the world gives them (FX4): `source`'s, or with null those above; each row's `field`, or with null its own value. */
  private across(source: string | null, field: string | null): Arg {
    const column = this.world.across?.(source, field) ?? null
    if (column === null) return scalar(ERRORS.trashed)
    if (source === null) this.above = true
    else this.rows.add(source)
    if (field !== null) this.fieldsAcross.add(field)
    return columnList(column)
  }

  private rowsOf(id: string): readonly FormulaRow[] | ErrorValue {
    const ids = this.world.rows(id)
    if (ids === null) return ERRORS.trashed
    this.rows.add(id)
    return ids.filter((row) => row !== this.world.self)
  }

  private aboveRows(): readonly FormulaRow[] {
    this.above = true
    return this.world.above(this.world.self).filter((row) => row !== this.world.self)
  }

  /** A value read as a number; text from a node standing for its rows says a list was given. */
  private number(s: Scalar): number | ErrorValue {
    const n = toNumber(s.v, this.options.decimalMark)
    if (typeof n === 'number') return n
    if (n.why === 'not-a-number' && s.from !== undefined && (this.world.rows(s.from)?.length ?? 0) > 0) {
      return ERRORS.listAsValue
    }
    return n
  }

  private binary(node: BinaryNode): FormulaValue {
    const a = this.value(node.left)
    if (a.v.kind === 'error') return a.v
    const b = this.value(node.right)
    if (b.v.kind === 'error') return b.v
    const op = node.op
    if (op === '&') return text(toText(a.v, this.options.decimalMark) + toText(b.v, this.options.decimalMark))
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      const c = compareValues(a.v, b.v)
      return typeof c === 'number' ? bool(holds(op, c)) : c
    }
    if (a.v.kind === 'date' || b.v.kind === 'date') return this.dateArithmetic(op, a, b)
    const x = this.number(a)
    if (typeof x !== 'number') return x
    const y = this.number(b)
    if (typeof y !== 'number') return y
    switch (op) {
      case '+':
        return num(approxAdd(x, y))
      case '-':
        return num(approxSub(x, y))
      case '*':
        return num(x * y)
      case '/':
        return y === 0 ? ERRORS.divZero : num(x / y)
      default:
        return num(x ** y)
    }
  }

  /** A date minus a date is days; a date plus or minus a number is a date; nothing else takes a date. */
  private dateArithmetic(op: string, a: Scalar, b: Scalar): FormulaValue {
    if (a.v.kind === 'date' && b.v.kind === 'date') {
      return op === '-' ? num(approxSub(dayNumber(a.v), dayNumber(b.v))) : ERRORS.wrongType
    }
    if (a.v.kind === 'date' && (op === '+' || op === '-')) {
      const n = this.number(b)
      if (typeof n !== 'number') return n
      return fromDayNumber(dayNumber(a.v) + (op === '+' ? n : -n), a.v.minutes !== undefined)
    }
    if (b.v.kind === 'date' && op === '+') {
      const n = this.number(a)
      if (typeof n !== 'number') return n
      return fromDayNumber(dayNumber(b.v) + n, b.v.minutes !== undefined)
    }
    return ERRORS.wrongType
  }
}

/** A parsed formula evaluated against a world: its value, and what it read. */
export function evaluateFormula(
  parsed: ParsedFormula,
  world: FormulaWorld,
  options: FormulaOptions,
): { readonly value: FormulaValue; readonly reads: FormulaReads } {
  const ev = new Evaluation(world, options)
  let value: FormulaValue = ERRORS.parse
  if (parsed.body !== null) {
    value = ev.value(parsed.body).v
    if (value.kind === 'empty') value = num(0)
  }
  return {
    value,
    reads: {
      values: ev.values,
      rows: ev.rows,
      above: ev.above,
      fields: ev.fields,
      fieldsAcross: ev.fieldsAcross,
      clock: ev.clock,
    },
  }
}

/** A row's text parsed and evaluated; null when it holds no formula. */
export function evaluateText(
  text: string,
  world: FormulaWorld,
  options: FormulaOptions,
): { readonly value: FormulaValue; readonly reads: FormulaReads } | null {
  const parsed = parseFormula(text, options)
  return parsed === null ? null : evaluateFormula(parsed, world, options)
}
