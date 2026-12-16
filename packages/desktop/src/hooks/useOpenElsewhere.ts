import { useCallback } from 'react'
import { useInHelperPane } from '../contexts/HelperPaneContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useInSidePane, useSidePane } from '../contexts/SidePaneContext.js'
import { isModKey } from '../lib/keys.js'
import { openingRow } from './useDrawnTemplate.js'

/** The keys a press carries, from a React or a DOM mouse event. */
export interface OpenKeys {
  metaKey: boolean
  /** Cmd's role off the Mac (`isModKey`), for a port (2026-11-14). */
  ctrlKey?: boolean
  shiftKey: boolean
  altKey: boolean
}

/**
 * Where a press with Cmd or Shift opens a node (W1, W3,
 * docs/plans/tabs-and-windows.md): Cmd (Ctrl off the Mac) in a new tab, Shift in the side pane
 * beside the page, and from inside the side pane in the main view: Shift
 * means the other pane (your answer, 2026-11-18). The same keys on a link in a row's text, a row resting as
 * a pill, a value's pill and a bullet's double-click. Returns whether the
 * press asked for either, so the caller leaves its plain gesture alone. Alt
 * belongs to the in-place portal, and Shift asks for nothing where no side
 * pane opens (quick capture's window) or in a tool's tab, where
 * Shift opens the main view as it does in the side pane: a press there opens
 * in the main view.
 */
export function useOpenElsewhere(): (blockId: string, keys: OpenKeys, ancestorIds?: readonly string[]) => boolean {
  const { openInNewTab } = useNavigationContext()
  const sidePane = useSidePane()
  const inHelperPane = useInHelperPane()
  // From inside the side pane, a new tab is the window's (2026-11-17).
  const inSidePane = useInSidePane()
  return useCallback(
    (blockId: string, keys: OpenKeys, ancestorIds?: readonly string[]) => {
      if (keys.altKey) return false
      // A row's own (a pill row, a bullet) walks its path; a link jumps.
      if (isModKey({ metaKey: keys.metaKey, ctrlKey: keys.ctrlKey ?? false })) {
        openingRow(blockId, () => void (inSidePane ? sidePane.openInMainTab : openInNewTab)(blockId, ancestorIds))
        return true
      }
      if (keys.shiftKey && sidePane.available && !inHelperPane) {
        openingRow(blockId, () => void (inSidePane ? sidePane.openInMainView : sidePane.openToSide)(blockId))
        return true
      }
      return false
    },
    [openInNewTab, sidePane, inHelperPane, inSidePane],
  )
}
