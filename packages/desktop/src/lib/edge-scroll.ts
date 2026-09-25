import { chromeInset } from './chrome.js'

// How close to the scroller's visible edge a drag has to come before the
// view scrolls, and how fast it goes at the very edge (px per frame).
export const EDGE_SCROLL_ZONE = 60
export const EDGE_SCROLL_MAX = 14

/**
 * Pixels to scroll this frame for a pointer at `clientY`: negative near the
 * top, positive near the bottom, 0 in between, growing linearly to
 * EDGE_SCROLL_MAX at the edge. Used by row DnD and by the marquee.
 *
 * The scroller runs to the top of the window, under the titlebar, so its
 * own top edge is not where the user can see. Measuring the zone from there
 * would put the whole of it behind the chrome, and dragging upward would
 * never scroll.
 */
export function edgeScrollDelta(clientY: number, scroller: HTMLElement): number {
  const rect = scroller.getBoundingClientRect()
  const visibleTop = rect.top + chromeInset()
  if (clientY < visibleTop + EDGE_SCROLL_ZONE) {
    const t = (EDGE_SCROLL_ZONE - (clientY - visibleTop)) / EDGE_SCROLL_ZONE
    return -Math.min(1, Math.max(0, t)) * EDGE_SCROLL_MAX
  }
  if (clientY > rect.bottom - EDGE_SCROLL_ZONE) {
    const t = (EDGE_SCROLL_ZONE - (rect.bottom - clientY)) / EDGE_SCROLL_ZONE
    return Math.min(1, Math.max(0, t)) * EDGE_SCROLL_MAX
  }
  return 0
}

/** The element that scrolls the outline: `.app-main`, else the container. */
export function outlineScroller(container: HTMLElement): HTMLElement {
  return (container.closest('.app-main') as HTMLElement | null) ?? container
}
