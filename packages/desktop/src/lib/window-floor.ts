// The main column is never narrower than the sidebar's default width (#2230).
// The window's least width is what that leaves room for beside the sidebar
// and the side pane, and the sidebar drags no wider than the window allows.

import { SIDE_PANE_MIN_WIDTH, SIDEBAR_DEFAULT_WIDTH } from '@aleph/shared'
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from './sidebar-width.js'

/** The window's least width with a sidebar `sidebar` wide (0 while hidden), and the side pane open or not. */
export function leastWindowWidth(sidebar: number, pane: boolean): number {
  return sidebar + SIDEBAR_DEFAULT_WIDTH + (pane ? SIDE_PANE_MIN_WIDTH : 0)
}

/** The widest the sidebar drags in this window, the side pane at its narrowest if it is open. */
export function widestSidebar(): number {
  const pane = document.querySelector('.side-pane') !== null
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - leastWindowWidth(0, pane)))
}

/** Asks the main process to hold the window at this width or more. */
export function holdWindowWidth(width: number): void {
  try {
    window.aleph.holdWindowWidth(width)
  } catch {
    // why: no bridge under test.
  }
}
