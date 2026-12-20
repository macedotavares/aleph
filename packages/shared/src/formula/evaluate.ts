// A formula evaluated (FX1, docs/plans/fx1-the-formula-language.md §4).
//
// Every argument is evaluated in its slot: one value, a list, or either.
// A link yields its node's value where a value is taken and its rows where
// a list is; where either is, a node that is plain text stands for its rows
// (`SUM([[Expenses]])`) and any other for its value (`SUM([[Rent]])`).
// Every list leaves the formula's own node out, so a formula never sums
// itself. Each evaluation says what it read, for FX2 to run it again when a
// write changes any of it.
//
// A list is a value too (FX6, docs/plans/fx6-nodes-and-lists.md D1 to D5):
// an operator or a function given one where it takes one value runs once per
// item and gives a list of plain values (`spread`, D4), and a formula whose
// body is a list has that list as its result.

import type {
  FormulaAncestorNode,
  FormulaBinaryOp,
  FormulaColumn,
  FormulaList,
  FormulaNode,
  FormulaOwnerNode,
  FormulaOptions,
  FormulaReads,
  FormulaResult,
  FormulaRow,
  FormulaValue,
  FormulaWorld,
  ParsedFormula,
} from '../types/formula.js'
import type { Arg, FormulaCall, ListFrom, Scalar } from './call.js'
import { toNumber } from './coerce.js'
import { arity, FORMULA_FUNCTIONS } from './functions.js'
import { approxAdd, approxSub } from './numbers.js'
import { parseFormula } from './parse.js'
import { asFormulaList, listOf, listSummary, PerItem, perItem, scalar } from './spread.js'
import { bool, compareValues, dayNumber, EMPTY, ERRORS, fromDayNumber, holds, num, text, toText, type ErrorValue } from './values.js'

type FieldNode = Extract<FormulaNode, { kind: 'field' }>
/** An owner that names one node: a link, THIS, PARENT or ANCESTOR(…) (#1576); CHILDREN and ABOVE name a list. */
type OneNode = FormulaOwnerNode
type BinaryNode = Extract<FormulaNode, { kind: 'binary' }>
const MISSING: FormulaNode = { kind: 'missing', from: 0, to: 0 }

/** The three ways a function asks for an argument, as `FormulaCall` names them: where one value is taken, a list, or either. */
const ASKS = ['spread', 'list', 'either'] as const

/** A list of nodes read at once, as a column: the world that gives it names its rows by no id. */
const NO_ID = (): null => null

/** How many list results were worked out: each takes the next number as its `rev`, so two are never the same (D20, D21). */
let listResults = 0

/** A column as a list: its items made only when a function reads them one by one; of nodes when `from` says where they come from. */
function columnList(column: FormulaColumn, from: ListFrom | null): Arg {
  let items: FormulaValue[] | null = null
  return {
    kind: 'list',
    column,
    ...(from === null ? {} : { from }),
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

  /** A node where one value has to stand: a list there is `#VALUE!` (D5). */
  private value(node: FormulaNode): Scalar {
    const got = this.spread(node)
    return got.kind === 'scalar' ? got : scalar(ERRORS.listAsValue)
  }

  /**
   * A node where one value is taken (D4): one value, or a list, which the
   * operator or the function taking it runs over item by item. CHILDREN,
   * ABOVE and a property across them are lists here; a link, PARENT and
   * ANCESTOR(…) yield their node's value, as before.
   */
  spread(node: FormulaNode): Arg {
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
        if (node.word === 'PARENT') return this.viaNode(node, (id) => this.linked(id))
        return this.list(node)
      case 'ancestor':
        return this.viaNode(node, (id) => this.linked(id))
      case 'field':
        return namesList(node.of) && node.own !== true ? this.list(node) : this.fieldValue(node)
      case 'field-name':
        return scalar(ERRORS.unknownField)
      case 'call':
        return this.call(node.name, node.args)
      case 'unary':
        return perItem([this.spread(node.arg)], (a) => this.signed(node.op, a))
      case 'percent':
        return perItem([this.spread(node.arg)], (a) => this.percent(a))
      case 'binary':
        return this.binary(node)
    }
  }

  private signed(op: '-' | '+', a: Scalar): Scalar {
    if (op === '+' || a.v.kind === 'error') return a
    if (a.v.kind === 'date') return scalar(ERRORS.wrongType)
    const n = this.number(a)
    return scalar(typeof n === 'number' ? num(-n) : n)
  }

  private percent(a: Scalar): Scalar {
    if (a.v.kind === 'date') return scalar(ERRORS.wrongType)
    const n = this.number(a)
    return scalar(typeof n === 'number' ? num(n / 100) : n)
  }

  /** A node where a list is taken: a node's rows (a link, PARENT, ANCESTOR), `CHILDREN`, `ABOVE`, a field across them; any other a value. */
  list(node: FormulaNode): Arg {
    if (isOneNode(node) && !isThis(node)) return this.viaNode(node, (id) => this.rowsList(id, null))
    if (node.kind === 'word') {
      if (node.word === 'THIS') return scalar(ERRORS.cycle)
      return this.rowsList(node.word === 'CHILDREN' ? this.world.self : null, null)
    }
    if (node.kind === 'field') {
      const of = node.of
      if (isThis(of) || node.own === true) return this.fieldValue(node)
      if (of.kind === 'word' && namesList(of)) return this.rowsList(of.word === 'CHILDREN' ? this.world.self : null, node.field.id)
      return this.viaNode(of, (id) => this.rowsList(id, node.field.id))
    }
    return this.spread(node)
  }

  /** `source`'s rows, or with null the rows above THIS, a list of nodes; each row's `field`, a list of plain values. */
  private rowsList(source: string | null, field: string | null): Arg {
    if (this.world.across !== undefined) return this.across(source, field)
    const ids = source === null ? this.aboveRows() : this.rowsOf(source)
    if ('code' in ids) return scalar(ids)
    if (field === null) {
      const node = (i: number): string | null => {
        const row = ids[i]
        return typeof row === 'string' ? row : null
      }
      return listOf(
        ids.map((id) => this.world.value(id)),
        { key: source, picks: null, node },
      )
    }
    this.fieldsAcross.add(field)
    return listOf(ids.map((id) => this.world.field(id, field)))
  }

  /** A node where a value or a list is taken: a node standing for its rows when it is plain text, else its value (a link's rule, PARENT's and ANCESTOR's too). */
  either(node: FormulaNode): Arg {
    if (isOneNode(node) && !isThis(node)) return this.viaNode(node, (id) => (this.standsForRows(id) ? this.rowsList(id, null) : this.linked(id)))
    if (node.kind === 'word') return this.list(node)
    if (node.kind === 'field') {
      const of = node.of
      if (isThis(of) || node.own === true) return this.fieldValue(node)
      if (namesList(of)) return this.list(node)
      return this.viaNode(of, (id) => (this.standsForRows(id) ? this.rowsList(id, node.field.id) : this.ownField(id, node.field.id)))
    }
    return this.spread(node)
  }

  /**
   * The node an owner names, handed to `then`, or the error that says why none
   * is (#1576): a link's own; THIS; PARENT, `ANCESTOR(1)`; ANCESTOR by a tag
   * (a link to a tag's block) or by a count.
   */
  private viaNode<T extends Arg>(of: OneNode, then: (id: string) => T): T | Scalar {
    const id = this.nodeOf(of)
    return typeof id === 'string' ? then(id) : scalar(id)
  }

  private nodeOf(of: OneNode): string | ErrorValue {
    if (of.kind === 'link') return of.link.id
    if (of.kind === 'word') {
      if (of.word === 'THIS') return this.world.self
      return of.word === 'PARENT' ? (this.ancestor({ levels: 1 }) ?? ERRORS.noAncestor) : ERRORS.listAsValue
    }
    return this.ancestorOf(of)
  }

  private ancestorOf(node: FormulaAncestorNode): string | ErrorValue {
    if (node.args.length !== 1) return ERRORS.arguments
    const arg = node.args[0] ?? MISSING
    if (arg.kind === 'link') {
      const found = this.ancestor({ tag: arg.link.id })
      if (found !== null) return found
    }
    const count = this.value(arg)
    const n = this.number(count)
    if (typeof n !== 'number') return n
    if (!Number.isInteger(n) || n < 1) return ERRORS.notALevel
    return this.ancestor({ levels: n }) ?? ERRORS.noAncestor
  }

  /** The world's ancestor, or its error; null for a tag's link that names no tag, read then as a count. */
  private ancestor(by: { readonly levels: number } | { readonly tag: string }): string | ErrorValue | null {
    const found = this.world.ancestor(this.world.self, by)
    if ('node' in found) return found.node
    switch (found.none) {
      case 'top':
        return ERRORS.noAncestor
      case 'untagged':
        return ERRORS.untagged
      case 'gone':
        return ERRORS.trashed
      default:
        return null
    }
  }

  /**
   * A function called. Each argument is evaluated once, when the function
   * first asks for it in a slot, so `IF` reads only the branch it takes. Given
   * a list where it takes one value, the function runs once per item and
   * gives a list of plain values (D4).
   */
  private call(name: string, args: readonly FormulaNode[]): Arg {
    const f = FORMULA_FUNCTIONS.get(name.toUpperCase())
    if (f === undefined) return scalar(ERRORS.name)
    const [min, max] = arity(f)
    if (args.length < min || args.length > max) return scalar(ERRORS.arguments)
    const arg = (i: number): FormulaNode => args[i] ?? MISSING
    // Each argument's answer by the way it was asked, three places an argument.
    const asked: Array<Arg | undefined> = []
    const once = (ask: 0 | 1 | 2, i: number): Arg => (asked[i * 3 + ask] ??= this[ASKS[ask]](arg(i)))
    const runs = new PerItem()
    const call: FormulaCall = {
      count: args.length,
      missing: (i) => arg(i).kind === 'missing',
      value: (i) => runs.item(once(0, i)),
      list: (i) => once(1, i),
      either: (i) => once(2, i),
      today: () => {
        this.clock = true
        return this.world.today
      },
      options: this.options,
    }
    return runs.all(() => scalar(f.run(call)))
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

  /** A field read where one value is taken: one node's own; CHILDREN's and ABOVE's are lists. */
  private fieldValue(node: FieldNode): Scalar {
    const of = node.of
    if (namesList(of)) return scalar(ERRORS.listAsValue)
    return this.viaNode(of, (id) => this.ownField(id, node.field.id))
  }

  private ownField(owner: string, field: string): Scalar {
    this.fields.add(`${owner} ${field}`)
    return scalar(this.world.field(owner, field), false)
  }

  /** A list's rows read at once, as the world gives them (FX4): `source`'s, or with null those above; each row's `field`, or with null its own value. */
  private across(source: string | null, field: string | null): Arg {
    const column = this.world.across?.(source, field) ?? null
    if (column === null) return scalar(ERRORS.trashed)
    if (source === null) this.above = true
    else this.rows.add(source)
    if (field !== null) this.fieldsAcross.add(field)
    return columnList(column, field === null ? { key: source, picks: null, node: NO_ID } : null)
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

  /** An operator over its two sides, item by item when either is a list (D4). An error on the left stops it: the right is never read. */
  private binary(node: BinaryNode): Arg {
    const a = this.spread(node.left)
    if (a.kind === 'scalar' && a.v.kind === 'error') return scalar(a.v)
    const b = this.spread(node.right)
    return perItem([a, b], (x, y) => scalar(this.binaryOf(node.op, x, y)))
  }

  private binaryOf(op: FormulaBinaryOp, a: Scalar, b: Scalar): FormulaValue {
    if (a.v.kind === 'error') return a.v
    if (b.v.kind === 'error') return b.v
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

/** Whether a node names one node: a link, THIS, PARENT or ANCESTOR(…). */
function isOneNode(node: FormulaNode): node is FormulaOwnerNode {
  return node.kind === 'link' || node.kind === 'ancestor' || (node.kind === 'word' && !namesList(node))
}

/** Whether an owner names a list: CHILDREN or ABOVE. */
function namesList(node: FormulaOwnerNode): boolean {
  return node.kind === 'word' && (node.word === 'CHILDREN' || node.word === 'ABOVE')
}

function isThis(node: FormulaNode): boolean {
  return node.kind === 'word' && node.word === 'THIS'
}

/** What an evaluation gives: the formula's result, what it read, and its items when the result is a list. */
export interface FormulaEvaluated {
  /** One value, or a list's summary (D20). */
  readonly value: FormulaResult
  readonly reads: FormulaReads
  /** The whole list behind a list result, for as long as the world it read stands; null for one value. */
  readonly list: FormulaList | null
}

/** A formula's result where one value has to stand: a list there is `#VALUE!` (D5). */
export function oneValue(result: FormulaResult): FormulaValue {
  return result.kind === 'list' ? ERRORS.listAsValue : result
}

/** A parsed formula evaluated against a world: its result, one value or a list (D2), and what it read. */
export function evaluateFormula(parsed: ParsedFormula, world: FormulaWorld, options: FormulaOptions): FormulaEvaluated {
  const ev = new Evaluation(world, options)
  let value: FormulaResult = ERRORS.parse
  let list: FormulaList | null = null
  if (parsed.body !== null) {
    const got = ev.spread(parsed.body)
    if (got.kind === 'list') {
      list = asFormulaList(got)
      value = listSummary(list, ++listResults)
    } else value = got.v.kind === 'empty' ? num(0) : got.v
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
    list,
  }
}

/** A row's text parsed and evaluated; null when it holds no formula. */
export function evaluateText(text: string, world: FormulaWorld, options: FormulaOptions): FormulaEvaluated | null {
  const parsed = parseFormula(text, options)
  return parsed === null ? null : evaluateFormula(parsed, world, options)
}
