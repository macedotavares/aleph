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
export type DateConstant = 'now' | 'today'

export interface TypedValue {
  type: PrimitiveType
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
      // Legacy shape: queries written before the op existed named a single
      // tag, meaning `has-any [tag]`. Still parsed (CLAUDE §6), never
      // written for new queries. See `tagFilterParts`.
      tag?: string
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
      // Legacy identity: queries written before the key migration named the
      // definition by UUID. Still parsed so existing org files keep working
      // (CLAUDE §6, forward-only), never written for new queries. Exactly
      // one of `key` / `propertyId` is present.
      propertyId?: string
      op: PropertyOp
      values: TypedValue[]
    }
  | { kind: 'relation'; relation: SearchRelation; target: string }
  | {
      kind: 'text'
      text: string
      // false: every word, each as a prefix, anywhere in the block.
      // true: the phrase as typed, case-insensitively.
      exact?: boolean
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
      kind: 'time'
      field: TimeField
      // `before` / `after` a local day (`date`, `YYYY-MM-DD` or `today`),
      // or `within` the last `days` × 24 hours.
      op: 'before' | 'after' | 'within'
      date?: string
      days?: number
    }

// A relation between the matched block and a picked block X (O2b). The
// structure relations read every placement, clones included: a clone is
// the block itself, so a block cloned under X is a child of X. The link
// relations match the References panel: `references` is links, the parents
// of X's placements ("cloned in") and property values pointing at X.
export type SearchRelation =
  | 'child-of'
  | 'parent-of'
  | 'descendant-of'
  | 'ancestor-of'
  | 'links-to'
  | 'linked-from'
  | 'references'

// `done` is when a task was ticked (O8b), kept as Org's `CLOSED:` line; a
// block that isn't a done task has no such time and never matches.
export type TimeField = 'created' | 'edited' | 'done'

/** Which tasks a task clause matches (O8b). */
export type TaskFilterState = 'any' | 'todo' | 'done'

export type ShapeFilter = 'children' | 'multi-placed'

export interface SearchQuery {
  filter: FilterNode | null
  limit?: number
}

export const DEFAULT_SEARCH_LIMIT = 200

/**
 * A tag filter's op and tags, whichever shape it was stored in. The legacy
 * `{ kind: 'tag', tag }` reads as `has-any [tag]`; a node with neither
 * field reads as an empty `has-any`, which matches nothing.
 */
export function tagFilterParts(
  node: Extract<FilterNode, { kind: 'tag' }>,
): { op: TagOp; tags: string[] } {
  const tags = node.tags ?? (node.tag !== undefined && node.tag !== '' ? [node.tag] : [])
  return { op: node.op ?? 'has-any', tags }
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
