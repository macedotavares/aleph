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
      propertyId: string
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
