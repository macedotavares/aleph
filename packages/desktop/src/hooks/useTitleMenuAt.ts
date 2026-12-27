import { useCallback, useState, type MouseEvent } from 'react'

/** Where a title's right-click opened its menu, and the handlers that open and close it. */
export interface TitleMenuAt {
  /** Where the menu opened; null while it is closed. */
  menuPos: { x: number; y: number } | null
  closeMenu: () => void
  /** The title's `onContextMenu`: opens the menu at the pointer, while the title has one. */
  onContextMenu: (e: MouseEvent<HTMLElement>) => void
}

/**
 * A section's or a Calendar level's title, whose right-click opens the row's
 * menu (`BlockMenu`) at the pointer: a year's, a month's and a day's, and the
 * Notebook's and the Library's (backlog #2134). `hasMenu` false: the title
 * keeps the window's own right-click.
 */
export function useTitleMenuAt(hasMenu: boolean): TitleMenuAt {
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => {
    setMenuPos(null)
  }, [])
  const onContextMenu = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (!hasMenu) return
      e.preventDefault()
      e.stopPropagation()
      setMenuPos({ x: e.clientX, y: e.clientY })
    },
    [hasMenu],
  )
  return { menuPos, closeMenu, onContextMenu }
}
