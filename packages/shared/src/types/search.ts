import type { PrimitiveType } from './block.js'

export type PropertyOp =
  // Set membership — values list defines the test set.
  | 'has-any'
  | 'has-all'
  // Presence — values list ignored.
  | 'exists'
  | 'not-exists'
  // Type-aware comparison — multi-value semantics: ANY value satisfies.
  // For non-comparable types (text/url/etc.) the comparison falls back
  // to string ordering. For numbers, the SQL compiler casts to REAL.
  // For dates the comparison is lexicographic, which matches ISO order.
  | 'eq'
  | 'neq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte'

// The subset of `PropertyOp` a tag clause uses. See `FilterNode`'s tag
// variant.
export type TagOp = Extract<PropertyOp, 'has-any' | 'has-all' | 'exists' | 'not-exists'>

// Built-in date constants for property filters. When a TypedValue carries
// `dateConstant`, the SQL compiler resolves it at query time and the
// `raw` field is ignored. Using a constant keeps a saved search "live" —
// `due-date < today` keeps working tomorrow without rewriting the query.
/** "This day" (#1587): the date of the Calendar day a search node sits on, resolved by its place before the query compiles (desktop services/search-here.ts). */
export const THIS_DAY = 'this-day'
export type DateConstant = 'now' | 'today' | typeof THIS_DAY

export interface TypedValue {
  type: PrimitiveType
  // A date's is a Date value's point: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM`
  // for a moment (2026-10-12).
  raw: string
  refBlockId?: string | null
  dateConstant?: DateConstant
}

export type FilterNode =
  | { kind: 'all'; children: FilterNode[] }
  | { kind: 'any'; children: FilterNode[] }
  | { kind: 'not'; child: FilterNode }
  | {
      kind: 'tag'
      // Which blocks match, by the tags they carry: at least one of `tags`
      // (`has-any`), every one of them (`has-all`), any tag at all
      // (`exists`) or none (`not-exists`, `tags` ignored). The names are
      // the property ops', so a tag clause reads like a property clause.
      op?: TagOp
      tags?: string[]
    }
  | {
      kind: 'property'
      // The property's key — the definition block's content, i.e.
      // `PropertyDefinition.name`. Stored instead of the definition's UUID
      // so a `:QUERY:` line in the org file stays readable by a human:
      //   {"kind":"property","key":"RATING","op":"gte",...}
      // rather than a1000000-0000-4000-a000-000000000005.
      //
      // Keys are unique in practice — property definitions are looked up by
      // content when created (`find_or_create_property_definition`).
      key?: string
      // The definition `key` names, filled in when the query is compiled
      // (`resolvePropertyKeys`); never stored.
      propertyId?: string
      op: PropertyOp
      values: TypedValue[]
    }
  | {
      kind: 'relation'
      relation: SearchRelation
      target: string
      // `part-of` alone: how many part-of links the chain may take, 1 for
      // the direct parts; absent for the whole chain.
      depth?: number
    }
  | {
      kind: 'text'
      text: string
      // false: every word, each as a prefix, anywhere in the block.
      // true: the phrase as typed, case-insensitively.
      exact?: boolean
    }
  | {
      // Meaning (S4, docs/plans/s4-meaning-in-search-nodes.md): the blocks
      // closest in meaning to `text`, from the semantic index. `count` is
      // the clause's window — it admits the `count` closest blocks among
      // what the query's other clauses allow (MEANING_DEFAULT_COUNT when
      // absent), and results order by the score while a query holds one.
      // Never valid under `not`: "far in meaning" has no edge a user could
      // predict, so the save refuses it and the executor matches nothing.
      kind: 'meaning'
      text: string
      count?: number
    }
  | {
      // Tasks (O8b): every task, the open ones (`todo`), or the done ones.
      // Not + any finds plain rows.
      kind: 'task'
      state: TaskFilterState
    }
  | {
      // Shape: where a block sits in the outline. `children`: rows under it.
      // `multi-placed`: more than one placement, which is what the clone
      // bullet shows. Not + either finds the opposite.
      kind: 'shape'
      shape: ShapeFilter
    }
  | {
      // Kind: what a block is for, from its `:KIND:`: a search node, a
      // code block or a quote. Not + one finds
      // the rest. A kind is set, where a type would be read from the content
      // (TASKS.md, "Types on blocks").
      kind: 'block-kind'
      is: KindFilter
    }
  | {
      // Origin (docs/plans/mcp-and-api.md, F6): where a block came from when
      // it wasn't typed in Aleph, `:ORIGIN:`. `elsewhere` is any of them; Not
      // + it finds the blocks you typed. `edited`, when set: edited by you
      // since, or never ("written by Claude and never edited by me").
      kind: 'origin'
      from: OriginFilter
      edited?: 'yes' | 'no'
    }
  | {
      kind: 'time'
      field: TimeField
      // `before` / `after` / `on` a local day (`date`, `YYYY-MM-DD` or
      // `today`), `before` / `after` a moment on it (`YYYY-MM-DDTHH:MM`,
      // 2026-10-12), or `within` the last `days` × 24 hours. These times are
      // never in the future, so the clause offers `today` with `on` alone
      // (2026-10-11).
      op: 'before' | 'after' | 'on' | 'within'
      date?: string
      days?: number
    }

// A relation between the matched block and a picked block X (O2b). The
// structure relations read every placement, clones included: a clone is
// the block itself, so a block cloned under X is a child of X. The link
// relations match the References panel: `references` is links, the parents
// of X's placements ("cloned in") and property values pointing at X.
// `part-of` follows the part-of fields' values to X, through the chain
// (docs/plans/part-of-and-inverse.md).
export type SearchRelation =
  | 'child-of'
  | 'parent-of'
  | 'descendant-of'
  | 'ancestor-of'
  | 'links-to'
  | 'linked-from'
  | 'references'
  | 'part-of'
  // Made at a place, or at a place part of it (docs/plans/where-made.md):
  // "made at Lisboa" finds what was made in Alvalade too.
  | 'made-at'

// `done` is when a task was ticked (O8b), kept as Org's `CLOSED:` line; a
// block that isn't a done task has no such time and never matches.
export type TimeField = 'created' | 'edited' | 'done'

/** Which tasks a task clause matches (O8b). */
export type TaskFilterState = 'any' | 'todo' | 'done'

export type ShapeFilter = 'children' | 'multi-placed'

/**
 * Which kind a Kind clause matches: what a block is for, from its `:KIND:`,
 * or what its text holds, from `blocks.type` (FD3).
 */
export type KindFilter = 'search' | 'code' | 'quote' | 'trail' | 'link' | 'number' | 'date' | 'formula'

export const KIND_FILTERS: readonly KindFilter[] = ['search', 'code', 'quote', 'trail', 'link', 'number', 'date', 'formula']

/** Where a block came from, as the Origin clause asks it: anywhere but Aleph's own typing, or one place. */
export type OriginFilter = 'elsewhere' | 'pasted' | 'phone' | 'app'
export const ORIGIN_FILTERS: readonly OriginFilter[] = ['elsewhere', 'pasted', 'phone', 'app']

/** The kinds read from the text, in `blocks.type` (FD3). */
export const CONTENT_KIND_FILTERS: readonly KindFilter[] = ['link', 'number', 'date']

export interface SearchQuery {
  filter: FilterNode | null
  limit?: number
  /**
   * Set by the reader alone, on a stored search that can't run
   * (`searchQueryProblem`, #1477): it runs as none, and its panel says so.
   * Never written: saving drops it.
   */
  unreadable?: true
}

export const DEFAULT_SEARCH_LIMIT = 200

/**
 * "This node" and "this node's parent" (FD2, docs/plans/fields.md): a
 * clause's node named by where the search node sits, in place of an id: a
 * relation's `target`, a value's `refBlockId`. A copy of the search node (a
 * tag's template) reads them from where the copy sits.
 */
export const THIS_NODE = 'this'
export const THIS_PARENT = 'this-parent'
export type ThisNode = typeof THIS_NODE | typeof THIS_PARENT

export function isThisNode(id: string | null | undefined): id is ThisNode {
  return id === THIS_NODE || id === THIS_PARENT
}

export const THIS_NODE_LABELS: Readonly<Record<ThisNode, string>> = {
  [THIS_NODE]: 'This node',
  [THIS_PARENT]: 'This node’s parent',
}

/** The tree with each "this" named by its block, or `missing` where there is none. */
export function resolveThisNodes(
  node: FilterNode,
  resolve: (which: ThisNode) => string | null,
  missing: string,
): FilterNode {
  switch (node.kind) {
    case 'all':
    case 'any':
      return { ...node, children: node.children.map(c => resolveThisNodes(c, resolve, missing)) }
    case 'not':
      return { ...node, child: resolveThisNodes(node.child, resolve, missing) }
    case 'relation':
      return isThisNode(node.target) ? { ...node, target: resolve(node.target) ?? missing } : node
    case 'property':
      return node.values.some(v => isThisNode(v.refBlockId))
        ? {
            ...node,
            values: node.values.map(v => (isThisNode(v.refBlockId) ? { ...v, refBlockId: resolve(v.refBlockId) ?? missing } : v)),
          }
        : node
    default:
      return node
  }
}

/** Whether a clause in the tree compares a date with "this day" (#1587). */
export function holdsThisDay(node: FilterNode): boolean {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.children.some(holdsThisDay)
    case 'not':
      return holdsThisDay(node.child)
    case 'property':
      return node.values.some((v) => v.dateConstant === THIS_DAY)
    case 'time':
      return node.date === THIS_DAY
    default:
      return false
  }
}

/**
 * The tree with each "this day" named by `iso`, the date of the day the
 * search sits on (#1587). With no day (`iso` null), each such clause matches
 * nothing: an empty Any, as a missing "this node" does.
 */
export function resolveThisDay(node: FilterNode, iso: string | null): FilterNode {
  switch (node.kind) {
    case 'all':
    case 'any':
      return { ...node, children: node.children.map((c) => resolveThisDay(c, iso)) }
    case 'not':
      return { ...node, child: resolveThisDay(node.child, iso) }
    case 'property':
      if (!node.values.some((v) => v.dateConstant === THIS_DAY)) return node
      if (iso === null) return { kind: 'any', children: [] }
      return { ...node, values: node.values.map((v) => (v.dateConstant === THIS_DAY ? { type: v.type, raw: iso } : v)) }
    case 'time':
      if (node.date !== THIS_DAY) return node
      return iso === null ? { kind: 'any', children: [] } : { ...node, date: iso }
    default:
      return node
  }
}

/** A meaning clause's window when it names none: the N closest blocks. */
export const MEANING_DEFAULT_COUNT = 25

/** A new Part of clause's depth: three links, a district of a city of a country's region. */
export const PART_OF_DEFAULT_DEPTH = 3

/** Whether any meaning clause sits in the tree (the executor and the
 * results hook both ask, to take the semantic path only when needed). */
/**
 * The texts a query's clauses by meaning ask the semantic index for,
 * trimmed: what a semantic pass names when it changes a clause's pool
 * (EA9, docs/plans/ea9-semantic-index-by-change.md, §4).
 */
export function meaningTexts(node: FilterNode): string[] {
  switch (node.kind) {
    case 'meaning': {
      const text = node.text.trim()
      return text === '' ? [] : [text]
    }
    case 'all':
    case 'any':
      return node.children.flatMap(meaningTexts)
    case 'not':
      return meaningTexts(node.child)
    default:
      return []
  }
}

export function holdsMeaningClause(node: FilterNode): boolean {
  switch (node.kind) {
    case 'meaning':
      return true
    case 'all':
    case 'any':
      return node.children.some(holdsMeaningClause)
    case 'not':
      return holdsMeaningClause(node.child)
    default:
      return false
  }
}

/**
 * Whether the main process keeps a query's results current by re-testing the
 * blocks each write changes (EA8, docs/plans/ea8-search-kept-current.md). A
 * relation that reads past a block (its descendants, its ancestors, another
 * block's links, a chain of parts) is kept too, run whole when a write
 * changes what it reads of the block it names (P5,
 * docs/plans/p5-every-search-node-kept.md); one by meaning too, its pool as
 * it ran, and run whole when a semantic pass names its text. One that reads
 * the clock runs whole, and its search nodes are named once writing pauses.
 */
export function keptByRetest(node: FilterNode): boolean {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.children.every(keptByRetest)
    case 'not':
      return keptByRetest(node.child)
    case 'meaning':
    case 'relation':
      return true
    case 'time':
      return node.op !== 'within' && node.date !== 'today'
    case 'property':
      // "This day" names a fixed date once resolved (#1587).
      return node.values.every((v) => v.dateConstant === undefined || v.dateConstant === THIS_DAY)
    default:
      return true
  }
}

/**
 * Whether a query reads the clock: a time Within N days or on Today, or a
 * date field against Today or Now. Its results change as time passes with
 * nothing written, so its search nodes read again at local midnight too
 * (EA8).
 */
export function readsClock(node: FilterNode): boolean {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.children.some(readsClock)
    case 'not':
      return readsClock(node.child)
    case 'time':
      return node.op === 'within' || node.date === 'today'
    case 'property':
      return node.values.some((v) => v.dateConstant === 'today' || v.dateConstant === 'now')
    default:
      return false
  }
}

/** Whether a `not` anywhere in the tree holds a meaning clause, which no
 * query may: the save refuses it and the executor returns no rows. */
export function meaningUnderNot(node: FilterNode): boolean {
  switch (node.kind) {
    case 'not':
      return holdsMeaningClause(node.child)
    case 'all':
    case 'any':
      return node.children.some(meaningUnderNot)
    default:
      return false
  }
}

/** A tag filter's op and tags; absent, an empty `has-any`, which matches nothing. */
export function tagFilterParts(
  node: Extract<FilterNode, { kind: 'tag' }>,
): { op: TagOp; tags: string[] } {
  return { op: node.op ?? 'has-any', tags: node.tags ?? [] }
}

export function emptySearchQuery(): SearchQuery {
  return { filter: null }
}

/**
 * What a search node with no title of its own is called wherever it is
 * displayed. The title stays empty in the block (and the org headline);
 * this label is drawn in its place, greyed in the editors, so the first
 * key the user types replaces it.
 */
export const UNTITLED_SEARCH_LABEL = 'Untitled search'

/**
 * One value a property holds somewhere, as its cell shows it, with the
 * number of live blocks carrying it. Feeds the property clause's value
 * picker (O2b); a clause that picks `text` matches exactly `count` blocks.
 */
export interface PropertyValueCount {
  text: string
  count: number
}
