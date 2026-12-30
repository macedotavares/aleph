import { useEffect } from 'react'
import { useSidePane } from '../contexts/SidePaneContext.js'
import { holdWindowWidth, leastWindowWidth } from '../lib/window-floor.js'

/** Keeps the window's least width to what its sidebar (0 while hidden) and side pane leave the main column (#2230). Draws nothing. */
export function WindowFloor({ sidebar }: { sidebar: number }) {
  const pane = useSidePane().tabs.length > 0
  const least = leastWindowWidth(sidebar, pane)
  useEffect(() => {
    holdWindowWidth(least)
  }, [least])
  return null
}
