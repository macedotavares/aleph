import type { PrimitiveType } from './block.js'

export type PropertyOp =
  | 'has-any'
  | 'has-all'
  | 'exists'
  | 'not-exists'

export interface TypedValue {
  type: PrimitiveType
  raw: string
  refBlockId?: string | null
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
