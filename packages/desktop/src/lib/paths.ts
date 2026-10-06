import {
  ANCHOR_LABELS,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  NON_NAVIGABLE_ANCHOR_IDS,
  type AncestorEntry,
} from '@aleph/shared'
import { formatBlockLabel } from './calendar.js'

// The one rule for what a path names (docs/plans/library-out-of-paths.md):
// the trail above a page, a References entry's path, and the path under a
// search or picker result all read it.

/**
 * A block no path names. The Library and Pinned are opened from their own
 * menus, and are no place a node lives; Root and Schema are structure.
 */
export function isLeftOutOfPaths(blockId: string): boolean {
  return blockId === LIBRARY_BLOCK_ID || blockId === FAVORITES_BLOCK_ID || NON_NAVIGABLE_ANCHOR_IDS.has(blockId)
}

/**
 * A block the trail above a page never names: Pinned, Root and Schema. The
 * Library is the one difference from a list's path: a page you walked to
 * from the Library page starts its trail with it, so it has a way back
 * (TASKS.md, 2026-10-06). Any other way in starts the trail past it.
 */
export function isLeftOutOfTrail(blockId: string): boolean {
  return blockId === FAVORITES_BLOCK_ID || NON_NAVIGABLE_ANCHOR_IDS.has(blockId)
}

/** One crumb of a path, with its index in the full path for navigation. */
export interface PathCrumb {
  index: number
  blockId: string
  label: string
}

/**
 * A path's crumbs as drawn: an anchor by its name, a day as "Friday, 1 May",
 * a tag by its name with spaces, anything else as its plain text.
 */
export function pathCrumbs(ancestors: AncestorEntry[]): PathCrumb[] {
  return ancestors.flatMap((a, index) =>
    isLeftOutOfPaths(a.blockId)
      ? []
      : [{
          index,
          blockId: a.blockId,
          label: ANCHOR_LABELS[a.blockId] ?? (formatBlockLabel(a.content, ancestors.slice(0, index)).trim() || '…'),
        }],
  )
}
