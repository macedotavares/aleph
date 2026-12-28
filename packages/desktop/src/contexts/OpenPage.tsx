import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react'
import { bridgeNotify } from '../services/data-version-bridge.js'
import { heldRows, type OpenPage } from '../services/held-rows.js'

const OpenPageContext = createContext<OpenPage | null>(null)

/**
 * A page open in a pane: the rows added by hand to its lists stay where they
 * were made until it closes (backlog #2153). A list another open page shows
 * too keeps them until that one closes.
 */
export function OpenPageProvider({ pageId, children }: { pageId: string; children: ReactNode }) {
  // A page is another as its node changes: its lists start again.
  const page = useMemo<OpenPage>(() => ({ id: pageId, lists: new Map() }), [pageId])
  useLayoutEffect(() => {
    heldRows.open(page)
    return () => {
      // The lists let go are read again where one shows still, and none read before is used.
      const gone = heldRows.close(page)
      if (gone.length > 0) bridgeNotify(gone.map((key) => `children:${key}`))
    }
  }, [page])
  return <OpenPageContext.Provider value={page}>{children}</OpenPageContext.Provider>
}

/** The open page shows the list `key`; `named` when its reads name the list it shows under. */
export function useShownOnPage(key: string, named: boolean, shows: boolean): void {
  const page = useContext(OpenPageContext)
  useLayoutEffect(() => {
    if (shows) page?.lists.set(key, named)
  }, [page, key, named, shows])
}
