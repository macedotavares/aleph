import { createContext, useContext, type ReactNode } from 'react'

// Tracks how deeply a row is nested inside expansions (link portals,
// inline references panels, property panels — anything that mounts a
// fresh `OutlineItem` for an existing block). Used as a recursion
// guard: portal state and references state are keyed by placement id
// and shared across all renderings of the same placement, so when a
// reference entry inside a portal happens to be the same block whose
// canonical row triggered the portal, the entry's row reads the
// "open" state and re-renders the portal, ad infinitum.
//
// `MAX_EXPANSION_DEPTH` caps the visible nesting. Past it, OutlineItem
// suppresses both its own portal and its references panel. We need
// at least 2 so the user-requested flow works: depth 0 = canonical
// outliner row, depth 1 = a row inside that row's references panel
// (or portal contents), depth 2 = anything inside that row would be
// suppressed — which is exactly the recursion break (the depth-2 row
// is typically the same block as depth 0, and reading its still-open
// portal/references state would otherwise loop forever).
const ExpansionDepthContext = createContext<number>(0)

export const MAX_EXPANSION_DEPTH = 2

export function useExpansionDepth(): number {
  return useContext(ExpansionDepthContext)
}

// Wrap children so any `OutlineItem` they mount sees `depth + 1`. Used
// by `PortalView` and the references-section entry renderer to mark
// the boundary where rendering crosses into "expanded" territory.
export function ExpansionDepthBoundary({ children }: { children: ReactNode }) {
  const depth = useContext(ExpansionDepthContext)
  return (
    <ExpansionDepthContext.Provider value={depth + 1}>
      {children}
    </ExpansionDepthContext.Provider>
  )
}
