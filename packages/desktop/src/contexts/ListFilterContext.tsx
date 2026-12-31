import { createContext, useContext } from 'react'
import type { ListPath } from '../lib/list-path.js'

// The filtered list a row stands under (docs/plans/view-filter.md): each
// list under it reads the rows its filter shows alone. A page whose view
// filters provides its own id, and so does a row whose own list filters,
// for the rows under it; null elsewhere.
export const ListFilterContext = createContext<string | null>(null)

/** The filtered list the rows here show under, or null. */
export function useListFilter(): string | null {
  return useContext(ListFilterContext)
}

// Where the rows here show on screen (backlog #1828, `lib/list-path.ts`): the
// lists from the page's own down to the list that draws them. A row's own list
// reads at the place it gives (`pathUnder`), and the main process picks the
// filter from it. '' outside any list: a row there starts a place of its own.
// Its Provider goes straight into the outline, with no component of its own,
// so a row's render renders nothing more for it.
const ListPathContext = createContext<ListPath>('')

/** Provides the place on screen of the list the rows inside belong to. */
export const ListPathProvider = ListPathContext.Provider

/** The place on screen of the list the rows here belong to. */
export function useListPath(): ListPath {
  return useContext(ListPathContext)
}
