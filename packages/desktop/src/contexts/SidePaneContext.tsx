import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { blockView, jumpPlace, useNavigationContext, type AppView } from './NavigationContext.js'

// The split's side pane (W3, docs/plans/tabs-and-windows.md): a second view
// on the right of the window, with its own Back and Forward, as a tab has.
// Opened from a row's menu ("Open to the side") or a Shift+click on a pill,
// from either side; opened again, the pane walks to the new node. The keys
// that walk a view, and Cmd+W, act on the pane while the caret is in it.

/** What the open pane hands the window: its walks, for the keys. */
export interface SidePaneHandle {
  jumpToBlock: (blockId: string) => Promise<void>
  back: () => void
  forward: () => void
}

interface SidePaneValue {
  /** False where there is no pane to open: quick capture's window. */
  available: boolean
  /** The view the pane opened on, and a key that changes with each open. */
  pane: { key: number; view: AppView } | null
  openToSide: (blockId: string) => Promise<void>
  close: () => void
  /** The open pane says how to walk it; null as it closes. */
  register: (handle: SidePaneHandle | null) => void
  /** The open pane's walks, when the caret is in it. */
  focusedPane: () => SidePaneHandle | null
  /**
   * A new tab in the main view, the window's tabs: what Open in new tab
   * does from inside the pane, whose own view has no tabs (2026-11-17).
   */
  openInMainTab: (blockId: string, ancestorIds?: readonly string[]) => Promise<void>
  /**
   * The node opened in the main view, where it lives, as a jump: what Shift
   * does from inside the pane, Shift meaning the other pane from either side
   * (your answer, 2026-11-18), and the pane's menu's Open in main view.
   */
  openInMainView: (blockId: string) => Promise<void>
}

const NONE: SidePaneValue = {
  available: false,
  pane: null,
  openToSide: async () => {},
  close: () => {},
  register: () => {},
  focusedPane: () => null,
  openInMainTab: async () => {},
  openInMainView: async () => {},
}

const SidePaneContext = createContext<SidePaneValue>(NONE)

/** True inside the side pane: its menus offer no Open to the side, and a new tab opens in the main view. */
const InsideSidePane = createContext(false)

export function InsideSidePaneProvider({ children }: { children: React.ReactNode }) {
  return <InsideSidePane.Provider value={true}>{children}</InsideSidePane.Provider>
}

/** Whether this surface is inside the side pane. */
export function useInSidePane(): boolean {
  return useContext(InsideSidePane)
}

/** Whether the focus is inside the side pane. */
export function focusInSidePane(): boolean {
  return document.activeElement?.closest('.side-pane') != null
}

export function SidePaneProvider({ children }: { children: React.ReactNode }) {
  // Under the main view's navigation: its tabs are the window's.
  const { openInNewTab: openInMainTab, jumpToBlock } = useNavigationContext()
  const [pane, setPane] = useState<{ key: number; view: AppView } | null>(null)
  const handle = useRef<SidePaneHandle | null>(null)
  const opens = useRef(0)

  const openToSide = useCallback(async (blockId: string) => {
    if (handle.current !== null) {
      await handle.current.jumpToBlock(blockId)
      return
    }
    let place: { stack: string[]; pathFrom: number }
    try {
      place = jumpPlace(await localDataService.getBlockBreadcrumbs(blockId))
    } catch {
      return // In the trash, or gone.
    }
    const view = blockView(blockId, place.stack, place.stack.length === 0 ? 0 : place.pathFrom)
    if (view !== null) setPane({ key: ++opens.current, view })
  }, [])

  const close = useCallback(() => {
    handle.current = null
    setPane(null)
  }, [])

  const register = useCallback((h: SidePaneHandle | null) => {
    handle.current = h
  }, [])

  const focusedPane = useCallback(() => (focusInSidePane() ? handle.current : null), [])

  const openInMainView = useCallback(async (blockId: string) => {
    await jumpToBlock(blockId, 'link')
  }, [jumpToBlock])

  const value = useMemo<SidePaneValue>(
    () => ({ available: true, pane, openToSide, close, register, focusedPane, openInMainTab, openInMainView }),
    [pane, openToSide, close, register, focusedPane, openInMainTab, openInMainView],
  )
  return <SidePaneContext.Provider value={value}>{children}</SidePaneContext.Provider>
}

export function useSidePane(): SidePaneValue {
  return useContext(SidePaneContext)
}
