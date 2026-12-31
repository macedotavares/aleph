import { createContext, useContext, type ReactNode } from 'react'
import { ListFilterContext } from './ListFilterContext.js'
import type { ListPath } from '../lib/list-path.js'

// Where the rows here show on screen (backlog #1828, `lib/list-path.ts`): the
// lists from the page's own down to the list that draws them. A row's own list
// reads at the place it gives (`pathUnder`), and the main process picks the
// filter from it. '' outside any list: a row there starts a place of its own.
const ListPathContext = createContext<ListPath>('')

/** The place on screen of the list the rows here belong to. */
export function useListPath(): ListPath {
  return useContext(ListPathContext)
}

/** The filtered list the rows here show under (`ListFilterContext`) and their place on screen, provided together. */
export function ListContexts({ filter, path, children }: { filter: string | null; path: ListPath; children: ReactNode }) {
  return (
    <ListFilterContext.Provider value={filter}>
      <ListPathContext.Provider value={path}>{children}</ListPathContext.Provider>
    </ListFilterContext.Provider>
  )
}
