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
