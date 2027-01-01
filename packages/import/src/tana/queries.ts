// A Tana search's conditions as an Aleph search node's query
// (docs/plans/tana-import.md, Searches). Tana's operators are those of its
// reference, https://tana.inc/docs/search-nodes. A condition Aleph can't ask
// is left out and named, never turned into one that asks something else.

import { THIS_DAY, THIS_NODE, THIS_PARENT, dayString, type FilterNode, type PropertyOp, type SearchRelation, type TypedValue } from '@aleph/shared'
import { readTanaDate, type TanaDate } from './dates.js'
import { flattened, type QueryGroup } from './flat-query.js'
import type { TanaCondition } from './full.js'
import type { FieldPlan } from './schema.js'

/** What a condition names, in Aleph's terms. */
export type Named =
  | { kind: 'tag'; tag: string }
  | { kind: 'field'; field: FieldPlan }
  /** With its date, for a day of the journal. */
  | { kind: 'node'; id: string; label: string; date: string | null }
  /** The whole workspace imported, which every node is in. */
  | { kind: 'everything' }

export interface QueryNames {
  zone: string
  named: (id: string) => Named | null
  /** The id of a day, there to be linked. */
  day: (iso: string) => string
}

export interface ReadQuery {
  /** Null when Aleph can ask none of it. */
  filter: QueryGroup | null
  /** The conditions left out, in Tana's words. */
  missing: string[]
}

/** What a condition comes to: a clause, one every node or no node meets, or null for one Aleph can't ask. */
type Asked = FilterNode | 'always' | 'never' | null

const KEYWORDS: Record<string, Asked> = {
  TODO: { kind: 'task', state: 'any' },
  DONE: { kind: 'task', state: 'done' },
  'NOT DONE': { kind: 'not', child: { kind: 'task', state: 'done' } },
  'IS SEARCH NODE': { kind: 'block-kind', is: 'search' },
  'HAS TAG': { kind: 'tag', op: 'exists', tags: [] },
  // Aleph's results never hold these, so "not" one of them asks nothing more.
  'IS TAG': 'never',
  'IS FIELD': 'never',
  'IS CALENDAR NODE': 'never',
  'IS COMMAND': 'never',
}

const TIMES = { CREATED: 'created', EDITED: 'edited', DONE: 'done' } as const

const RELATIONS: Record<string, SearchRelation> = {
  // What links, shows or holds the node as a value: Tana's own list of references.
  'LINKS TO': 'references',
  'CHILD OF': 'child-of',
  'OWNED BY': 'child-of',
}

const ABOVE: Record<string, string> = { PARENT: THIS_NODE, GRANDPARENT: THIS_PARENT }

const keywordOf = (c: TanaCondition): string => c.name.replace(/^>/u, '').trim().toUpperCase()

const negated = (asked: Asked): Asked => {
  if (asked === null) return null
  if (asked === 'always') return 'never'
  if (asked === 'never') return 'always'
  return { kind: 'not', child: asked }
}

class QueryReader {
  readonly missing: string[] = []

  constructor(private readonly names: QueryNames) {}

  /** The conditions Aleph can ask, all of them together. A search every node meets, or none, is one it can't. */
  read(conditions: readonly TanaCondition[]): FilterNode | null {
    const asked = this.group('all', conditions)
    if (typeof asked !== 'string') return asked
    this.missing.splice(0, this.missing.length, ...conditions.map((c) => this.wordsOf(c)))
    return null
  }

  private group(kind: 'all' | 'any', conditions: readonly TanaCondition[]): Asked {
    const children: FilterNode[] = []
    const settles = kind === 'all' ? 'never' : 'always'
    let settled = false
    let whole = conditions.length > 0
    for (const c of conditions) {
      const asked = this.condition(c)
      if (asked === settles) settled = true
      if (asked === null) {
        this.missing.push(this.wordsOf(c))
        whole = false
      } else if (typeof asked !== 'string') children.push(asked)
    }
    if (settled) return settles
    if (children.length > 0) return { kind, children }
    return whole ? (kind === 'all' ? 'always' : 'never') : null
  }

  private condition(c: TanaCondition): Asked {
    return c.values === null ? this.line(c) : this.entry(c, c.values)
  }

  /** What a condition is called among those left out. */
  private wordsOf(c: TanaCondition): string {
    const name = [c.name, c.typed ? '' : this.nameOf(c.id), c.date ?? '', 'a condition the export doesn’t name'].find((n) => n !== '') ?? ''
    return c.values === null || c.values.length === 0 ? name : `${name}: ${c.values.map((v) => this.wordsOf(v)).join(', ')}`
  }

  private nameOf(id: string): string {
    const named = this.names.named(id)
    if (named?.kind === 'tag') return `#${named.tag}`
    if (named?.kind === 'field') return named.field.name
    return named?.kind === 'node' ? named.label : ''
  }

  // --- a line of its own ------------------------------------------------------------

  private line(c: TanaCondition): Asked {
    if (c.date !== null) return this.onDate(c.date)
    const named = c.typed ? null : this.names.named(c.id)
    if (named === null) return this.keyword(keywordOf(c)) ?? (c.typed ? this.text(c.name) : null)
    if (named.kind === 'everything') return 'always'
    if (named.kind === 'tag') return { kind: 'tag', op: 'has-any', tags: [named.tag] }
    if (named.kind === 'field') return { kind: 'property', key: named.field.name, op: 'exists', values: [] }
    return { kind: 'relation', relation: 'descendant-of', target: named.id }
  }

  private keyword(word: string): Asked {
    if (Object.hasOwn(KEYWORDS, word)) return KEYWORDS[word] ?? null
    const last = /^(CREATED|EDITED|DONE) LAST (\d+) DAYS?$/u.exec(word)
    if (last !== null) return { kind: 'time', field: TIMES[last[1] as keyof typeof TIMES], op: 'within', days: Number(last[2]) }
    const date = /^FOR DATE (\d{4}-\d{2}-\d{2})$/u.exec(word)?.[1]
    if (date !== undefined) return this.onDate(date)
    const scope = /^(GRANDPARENT|PARENT)S DESCENDANTS(?: WITH(?: NON SEARCH)? REFS)?$/u.exec(word)?.[1]
    return scope === undefined ? null : { kind: 'relation', relation: 'descendant-of', target: ABOVE[scope] ?? THIS_NODE }
  }

  private text(words: string): Asked {
    // A pattern, or a keyword Aleph has nothing for: neither is a text to look for.
    const operator = /^\/.*\/$|^(?:NOT |IS |HAS |IN |ON |FOR |SIBLING NAMED|EDITED BY|MODIFIED BY|OVERDUE$|PARENT|GRANDPARENT)/u
    return words === '' || operator.test(words) ? null : { kind: 'text', text: words }
  }

  private onDate(text: string): Asked {
    const date = readTanaDate(text, this.names.zone)
    if (date?.period !== 'day' || date.value.end !== null) return null
    return { kind: 'relation', relation: 'links-to', target: this.names.day(dayString(date.value.start)) }
  }

  // --- an operator or a field ---------------------------------------------------------

  private entry(c: TanaCondition, values: readonly TanaCondition[]): Asked {
    const named = this.names.named(c.id)
    if (named?.kind === 'field') return this.field(named.field, 'eq', values)
    const word = keywordOf(c)
    if (word === 'AND') return this.whole('all', values)
    if (word === 'OR') return this.either(values)
    if (word === 'NOT') return negated(this.whole('all', values))
    if (word === 'LT' || word === 'GT' || word === 'DATE OVERLAPS') return this.compared(word, values)
    const relation = RELATIONS[word]
    return relation === undefined ? null : this.related(relation, values)
  }

  /** A group that means something else with a condition gone: null unless every one can be asked. */
  private whole(kind: 'all' | 'any', conditions: readonly TanaCondition[]): Asked {
    const before = this.missing.length
    const asked = this.group(kind, conditions)
    if (this.missing.length === before) return asked
    this.missing.length = before
    return null
  }

  /** An Or keeps the arms Aleph can ask; with none, the Or is what is missing. */
  private either(conditions: readonly TanaCondition[]): Asked {
    const before = this.missing.length
    const asked = this.group('any', conditions)
    if (asked === null || typeof asked === 'string') this.missing.length = before
    return asked
  }

  private compared(word: 'LT' | 'GT' | 'DATE OVERLAPS', entries: readonly TanaCondition[]): Asked {
    const op = word === 'LT' ? 'lt' : word === 'GT' ? 'gt' : 'eq'
    const children: FilterNode[] = []
    for (const entry of entries) {
      const named = this.names.named(entry.id)
      if (named?.kind !== 'field' || entry.values === null) return null
      const { field } = named
      if (field.type !== 'date' && (field.type !== 'number' || word === 'DATE OVERLAPS')) return null
      const asked = this.field(field, op, entry.values)
      if (asked === null || typeof asked === 'string') return null
      children.push(asked)
    }
    return children.length === 0 ? null : { kind: 'all', children }
  }

  private related(relation: SearchRelation, values: readonly TanaCondition[]): Asked {
    const children = values.map((v): FilterNode | null => {
      const target = this.nodeOf(v)
      return target === null ? null : { kind: 'relation', relation, target: target.id }
    })
    return children.length === 0 || children.includes(null) ? null : { kind: 'any', children: children.filter((x) => x !== null) }
  }

  private nodeOf(v: TanaCondition): { id: string; label: string } | null {
    if (v.values !== null || v.date !== null) return null
    const named = v.typed ? null : this.names.named(v.id)
    if (named?.kind === 'node') return named
    const above = named === null ? ABOVE[keywordOf(v)] : undefined
    return above === undefined ? null : { id: above, label: '' }
  }

  // --- a field's values ---------------------------------------------------------------

  /** A field against any of `values`; null unless each can be asked. */
  private field(field: FieldPlan, op: 'eq' | 'lt' | 'gt', values: readonly TanaCondition[]): Asked {
    const children = values.map((v) => this.fieldValue(field, op, v))
    if (children.length === 0) return op === 'eq' ? { kind: 'property', key: field.name, op: 'exists', values: [] } : null
    return children.includes(null) ? null : { kind: 'any', children: children.filter((x) => x !== null) }
  }

  private fieldValue(field: FieldPlan, op: 'eq' | 'lt' | 'gt', v: TanaCondition): FilterNode | null {
    if (v.values !== null) return null
    const asks = (ask: PropertyOp, held: TypedValue[]): FilterNode => ({ kind: 'property', key: field.name, op: ask, values: held })
    const word = keywordOf(v)
    const system = !v.typed && this.names.named(v.id) === null
    if (op === 'eq' && system && word === 'SET') return asks('exists', [])
    if (op === 'eq' && system && word === 'NOT SET') return asks('not-exists', [])
    if (field.type === 'date') return this.dateValue(asks, op, this.dateOf(v), word)
    if (field.type === 'free') {
      const held = this.freeValue(field, v)
      return held === null || op !== 'eq' ? null : asks('has-any', [held])
    }
    const raw = field.type === 'number' ? numberIn(v.name) : booleanIn(word)
    return raw === null ? null : asks(op, [{ type: field.type, raw }])
  }

  private dateOf(v: TanaCondition): string {
    const named = v.typed ? null : this.names.named(v.id)
    return v.date ?? (named?.kind === 'node' ? named.date : null) ?? v.name
  }

  private freeValue(field: FieldPlan, v: TanaCondition): TypedValue | null {
    const option = field.optionIds.get(v.name)
    const node = this.nodeOf(v) ?? (option === undefined ? null : { id: option, label: v.name })
    if (node !== null) return { type: 'free', raw: node.label, refBlockId: node.id }
    // PARENT.Field and a pattern name what Aleph has no words for.
    const plain = v.typed && v.name !== '' && !/^\/.*\/$|^(?:GRAND)?PARENT\b|^FOR RELATIVE DATE\b|^NOT DEFINED$|^DEFINED$/u.test(v.name)
    return plain ? { type: 'free', raw: v.name } : null
  }

  private dateValue(asks: (op: PropertyOp, held: TypedValue[]) => FilterNode, op: 'eq' | 'lt' | 'gt', text: string, word: string): FilterNode | null {
    const live = liveDay(word, op)
    if (live !== null) return asks(live.op, [live.value])
    const date = readTanaDate(text, this.names.zone)
    if (date === null) return null
    const { from, to } = ends(date)
    const at = (raw: string): TypedValue[] => [{ type: 'date', raw }]
    if (op === 'lt') return asks('lt', at(from))
    if (op === 'gt') return asks('gt', at(to))
    if (from === to) return asks('eq', at(from))
    // Any part of the value within the period.
    return {
      kind: 'all',
      children: [asks('gte', at(from)), asks('lte', at(to))],
    }
  }
}

/** A day that moves with the clock or with where the search sits. "After yesterday" is today or later, which Aleph can ask. */
function liveDay(word: string, op: 'eq' | 'lt' | 'gt'): { op: PropertyOp; value: TypedValue } | null {
  const m = /^(?:FOR RELATIVE DATE )?(TODAY|YESTERDAY|TOMORROW|PARENT)([+-]1)?$/u.exec(word)
  if (m === null) return null
  const [, day = '', shift] = m
  const from = day === 'YESTERDAY' || shift === '-1' ? -1 : day === 'TOMORROW' || shift === '+1' ? 1 : 0
  if (shift !== undefined && day !== 'PARENT') return null
  const value: TypedValue = { type: 'date', raw: '', dateConstant: day === 'PARENT' ? THIS_DAY : 'today' }
  if (from === 0) return { op, value }
  if (from === -1 && op === 'gt') return { op: 'gte', value }
  return from === 1 && op === 'lt' ? { op: 'lte', value } : null
}

function ends(date: TanaDate): { from: string; to: string } {
  const { start, end } = date.value
  const point = (at: typeof start): string =>
    at.time === null ? dayString(at) : `${dayString(at)}T${String(at.time.h).padStart(2, '0')}:${String(at.time.min).padStart(2, '0')}`
  return { from: point(start), to: point(end ?? start) }
}

const numberIn = (text: string): string | null => (text !== '' && Number.isFinite(Number(text)) ? String(Number(text)) : null)

const booleanIn = (word: string): string | null => (word === 'YES' || word === 'TRUE' ? 'true' : word === 'NO' || word === 'FALSE' ? 'false' : null)

/** A Tana search as a query, with what it leaves out. */
export function readQuery(conditions: readonly TanaCondition[], names: QueryNames): ReadQuery {
  const reader = new QueryReader(names)
  const filter = reader.read(conditions)
  return { filter: filter === null ? null : flattened(filter), missing: reader.missing }
}
