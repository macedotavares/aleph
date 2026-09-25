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
  | { kind: 'tag'; tag: string }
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

export interface SearchQuery {
  filter: FilterNode | null
  limit?: number
}

export const DEFAULT_SEARCH_LIMIT = 200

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
