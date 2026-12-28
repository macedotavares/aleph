import { useState } from 'react'

/** The picker a menu's Set property opened: where it stands, and the nodes it sets. */
interface Picking {
  anchor: HTMLElement
  blockIds: readonly string[]
}

/**
 * Set property on a selection, from the right-click menu (backlog #2143).
 * `targets` are the nodes of the rows highlighted as the menu opened, null
 * where the menu offers none. The entry copies them as it runs, so the picker
 * outlives the menu.
 */
export function useSetPropertyEntry(targets: readonly string[] | null, anchor: () => HTMLElement | null) {
  const [picking, setPicking] = useState<Picking | null>(null)
  const run =
    targets === null
      ? undefined
      : () => {
          const at = anchor()
          if (at !== null) setPicking({ anchor: at, blockIds: [...targets] })
        }
  return {
    /** How many nodes the entry takes, for its label. */
    count: targets?.length,
    run,
    picking,
    close: () => {
      setPicking(null)
    },
  }
}
