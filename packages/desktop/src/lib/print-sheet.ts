// The page a print or a PDF of a node is made from when the node's row menu
// asks for it (#2215): the node's page drawn out of sight
// (`components/PrintSheet.tsx`), so the page in front stays where it is. This
// holds which node the sheet shows, and hears when it has drawn it.

import { useSyncExternalStore } from 'react'

export interface Sheet {
  blockId: string
  /** The sheet says its page is drawn. */
  drawn: () => void
}

let sheet: Sheet | null = null
const listeners = new Set<() => void>()

function set(next: Sheet | null): void {
  sheet = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePrintSheet(): Sheet | null {
  return useSyncExternalStore(subscribe, () => sheet)
}

/** One sheet at a time: true while one is up. */
export function sheetIsUp(): boolean {
  return sheet !== null
}

/** Draws the node's page out of sight; resolves once it is drawn. */
export function drawSheet(blockId: string): Promise<void> {
  return new Promise((resolve) => {
    set({ blockId, drawn: resolve })
  })
}

export function clearSheet(): void {
  set(null)
}
