import { useCallback } from 'react'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useSidePane } from '../contexts/SidePaneContext.js'

/** The keys a press carries, from a React or a DOM mouse event. */
export interface OpenKeys {
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}

/**
 * Where a press with Cmd or Shift opens a node (W1, W3,
 * docs/plans/tabs-and-windows.md): Cmd in a new tab, Shift in the side pane
 * beside the page. The same keys on a link in a row's text, a row resting as
 * a pill, a value's pill and a bullet's double-click. Returns whether the
 * press asked for either, so the caller leaves its plain gesture alone. Alt
 * belongs to the in-place portal, and Shift asks for nothing where no side
 * pane opens (quick capture's window).
 */
export function useOpenElsewhere(): (blockId: string, keys: OpenKeys, ancestorIds?: readonly string[]) => boolean {
  const { openInNewTab } = useNavigationContext()
  const sidePane = useSidePane()
  return useCallback(
    (blockId: string, keys: OpenKeys, ancestorIds?: readonly string[]) => {
      if (keys.altKey) return false
      // A row's own (a pill row, a bullet) walks its path; a link jumps.
      if (keys.metaKey) {
        void openInNewTab(blockId, ancestorIds)
        return true
      }
      if (keys.shiftKey && sidePane.available) {
        void sidePane.openToSide(blockId)
        return true
      }
      return false
    },
    [openInNewTab, sidePane],
  )
}
