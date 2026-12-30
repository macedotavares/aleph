// The sidebar's width, kept on this computer across launches: dragged
// between its least and its most, the default when nothing is kept.

import { SIDEBAR_DEFAULT_WIDTH } from '@aleph/shared'

const SIDEBAR_WIDTH_KEY = 'aleph.sidebarWidth'
export const SIDEBAR_MIN_WIDTH = 180
export const SIDEBAR_MAX_WIDTH = 420

/** The kept width, held between the least and the most. */
export function readSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    if (!raw) return SIDEBAR_DEFAULT_WIDTH
    const n = parseInt(raw, 10)
    if (!Number.isFinite(n)) return SIDEBAR_DEFAULT_WIDTH
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, n))
  } catch {
    // why: unreadable storage opens at the default width.
    return SIDEBAR_DEFAULT_WIDTH
  }
}

export function keepSidebarWidth(width: number): void {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
  } catch {
    /* why: a width that can't be kept falls back to the default at the next launch. */
  }
}
