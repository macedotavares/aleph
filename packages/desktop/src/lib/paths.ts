import {
  ANCHOR_LABELS,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  ROOT_BLOCK_ID,
  type AncestorEntry,
} from '@aleph/shared'
import { formatBlockLabel } from './calendar.js'

// The one rule for what a path names (docs/plans/library-out-of-paths.md):
// the path above a page, a References entry's path, and the path under a
// search or picker result all read it.

/**
 * A block no path names. The Library and Pinned are opened from their own
 * menus, and are no place a node lives; Root is structure.
 */
export function isLeftOutOfPaths(blockId: string): boolean {
  return blockId === LIBRARY_BLOCK_ID || blockId === FAVORITES_BLOCK_ID || blockId === ROOT_BLOCK_ID
}

/**
 * A block the path above a page never names: Pinned and Root. The
 * Library is the one difference from a list's path: a page you walked to
 * from the Library page starts its path with it, so it has a way back
 * (TASKS.md, 2026-10-06). Any other way in starts the path past it.
 */
export function isLeftOutOfPath(blockId: string): boolean {
  return blockId === FAVORITES_BLOCK_ID || blockId === ROOT_BLOCK_ID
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
 *
 * `libraryAlone`: a path that is the Library alone names it. The Trash's
 * own rule (the user's answer of 2026-11-15): an entry says where it was
 * deleted from, and where Restore puts it back. Every other path leaves the
 * Library out.
 */
export function pathCrumbs(ancestors: AncestorEntry[], { libraryAlone = false }: { libraryAlone?: boolean } = {}): PathCrumb[] {
  const crumbs = ancestors.flatMap((a, index) =>
    isLeftOutOfPaths(a.blockId)
      ? []
      : [{
          index,
          blockId: a.blockId,
          label: ANCHOR_LABELS[a.blockId] ?? (formatBlockLabel(a.content, ancestors.slice(0, index)).trim() || '…'),
        }],
  )
  if (crumbs.length > 0 || !libraryAlone) return crumbs
  const index = ancestors.findIndex((a) => a.blockId === LIBRARY_BLOCK_ID)
  return index === -1 ? [] : [{ index, blockId: LIBRARY_BLOCK_ID, label: ANCHOR_LABELS[LIBRARY_BLOCK_ID] ?? 'Library' }]
}
