// Whether a search node's stored search can run (#1477). Its `:QUERY:` line
// is JSON that nothing checks as the file loads, and an edit outside Aleph
// can leave a clause half written: a relation clause with no relation threw
// inside the search, and the node listed nothing with no word why. The
// reader asks this before the search runs, and a search it can't read runs
// as none, its line in the file left as it was written.

import type { FilterNode, KindFilter, OriginFilter, PropertyOp, SearchRelation, TagOp, TaskFilterState, TimeField } from './types/search.js'

type Check = (value: unknown) => boolean
type Clause = Exclude<FilterNode['kind'], 'all' | 'any' | 'not'>

// Each list a record over its union, so a value the type gains and this
// file lacks fails the type check.
const RELATIONS: Record<SearchRelation, true> = {
  'child-of': true,
  'parent-of': true,
  'descendant-of': true,
  'ancestor-of': true,
  'links-to': true,
  'linked-from': true,
  references: true,
  'part-of': true,
  'made-at': true,
}
const PROPERTY_OPS: Record<PropertyOp, true> = {
  'has-any': true,
  'has-all': true,
  exists: true,
  'not-exists': true,
  eq: true,
  neq: true,
  lt: true,
  lte: true,
  gt: true,
  gte: true,
}
const TAG_OPS: Record<TagOp, true> = { 'has-any': true, 'has-all': true, exists: true, 'not-exists': true }
const TASK_STATES: Record<TaskFilterState, true> = { any: true, todo: true, done: true }
const SHAPES: Record<'children' | 'multi-placed', true> = { children: true, 'multi-placed': true }
const KINDS: Record<KindFilter, true> = { search: true, code: true, quote: true, trail: true, link: true, number: true, date: true, formula: true }
const ORIGINS: Record<OriginFilter, true> = { elsewhere: true, pasted: true, phone: true, app: true }
const EDITED: Record<'yes' | 'no', true> = { yes: true, no: true }
const TIME_FIELDS: Record<TimeField, true> = { created: true, edited: true, done: true }
const TIME_OPS: Record<'before' | 'after' | 'on' | 'within', true> = { before: true, after: true, on: true, within: true }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text: Check = (v) => typeof v === 'string'
const count: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const flag: Check = (v) => typeof v === 'boolean'
const oneOf =
  (set: Record<string, true>): Check =>
  (v) =>
    typeof v === 'string' && Object.hasOwn(set, v)
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v)
const texts: Check = (v) => Array.isArray(v) && v.every(text)
const typedValues: Check = (v) => Array.isArray(v) && v.every((x) => isRecord(x) && text(x['type']) && text(x['raw']))

/** The fields each clause's kind holds, and what each must be. */
const FIELDS: Record<Clause, Record<string, Check>> = {
  tag: { op: optional(oneOf(TAG_OPS)), tags: optional(texts) },
  property: { op: oneOf(PROPERTY_OPS), values: optional(typedValues), key: optional(text), propertyId: optional(text) },
  relation: { relation: oneOf(RELATIONS), target: text, depth: optional(count) },
  text: { text, exact: optional(flag) },
  meaning: { text, count: optional(count) },
  task: { state: oneOf(TASK_STATES) },
  shape: { shape: oneOf(SHAPES) },
  'block-kind': { is: oneOf(KINDS) },
  origin: { from: oneOf(ORIGINS), edited: optional(oneOf(EDITED)) },
  time: { field: oneOf(TIME_FIELDS), op: oneOf(TIME_OPS), date: optional(text), days: optional(count) },
}

function clauseProblem(node: unknown, path: string): string | null {
  if (!isRecord(node)) return `${path} is no clause`
  const kind = node['kind']
  if (kind === 'all' || kind === 'any') {
    const children = node['children']
    if (!Array.isArray(children)) return `${path}.children is no list`
    for (const [i, child] of children.entries()) {
      const problem = clauseProblem(child, `${path}.children[${String(i)}]`)
      if (problem !== null) return problem
    }
    return null
  }
  if (kind === 'not') return clauseProblem(node['child'], `${path}.child`)
  if (typeof kind !== 'string' || !Object.hasOwn(FIELDS, kind)) return `${path}.kind is no clause's kind`
  for (const [field, check] of Object.entries(FIELDS[kind as Clause])) {
    if (!check(node[field])) return `${path}.${field} is missing or wrong`
  }
  return null
}

/**
 * What stops a stored search from running: the first clause that can't, by
 * its path (`filter.children[1].relation is missing or wrong`), or null when
 * every clause can. Fields it doesn't know are left alone.
 */
export function searchQueryProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'the search is no object'
  if (!optional(count)(value['limit'])) return 'limit is no number'
  const filter = value['filter']
  return filter === null || filter === undefined ? null : clauseProblem(filter, 'filter')
}
