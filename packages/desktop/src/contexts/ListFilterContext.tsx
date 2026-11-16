import { createContext, useContext } from 'react'

// The filtered list a row stands under (docs/plans/view-filter.md): each
// list under it reads the rows its filter shows alone. A page whose view
// filters provides its own id, and so does a row whose own list filters,
// for the rows under it; null elsewhere.
export const ListFilterContext = createContext<string | null>(null)

/** The filtered list the rows here show under, or null. */
export function useListFilter(): string | null {
  return useContext(ListFilterContext)
}
