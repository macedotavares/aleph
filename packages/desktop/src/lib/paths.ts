import { FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  ROOT_BLOCK_ID,
  type AncestorEntry, present } from '@aleph/shared'
import { formatBlockLabel } from './calendar.js'
import { ANCHOR_LABELS } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { isRemoteRowId } from '@aleph/shared'
import { sharedAuthor } from './shared-author.js'

/** What a surface shows for a node it names by `text` (`useShownText`). */
type ShownText = (id: string, text: string, content?: string) => string

// The one rule for what a path names (docs/plans/library-out-of-paths.md):
// the path above a page, a References entry's path, and the path under a
// search or picker result all read it.

/**
 * A block no path names: Pinned, which holds a node without being where it
 * stands, and Root, which is structure. The Library is named in two places
 * alone: a list's path names it before a page it holds alone (`pathCrumbs`),
 * and the path above a page starts with it on a walk from the Library page.
 */
export function isLeftOutOfPath(blockId: string): boolean {
  return blockId === FAVORITES_BLOCK_ID || blockId === ROOT_BLOCK_ID
}

/** The name of the section that others' nodes are in: the node their files are under has no page of its own. */
export const NETWORK = 'Network'

/**
 * Whether a page's path is its own, whichever row it was opened from: someone's
 * public node is on Network under their name, and a row of the outline that is
 * the node opens it there (your word of 2026-12-29).
 */
export const keepsOwnPath = (blockId: string, ancestorIds: readonly string[]): boolean => isRemoteRowId(blockId) && ancestorIds[0] !== SHARED_BLOCK_ID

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
 * The Library starts a path whose first page lives in it alone, so the path
 * says where that page is, as the Notebook or the Calendar starts theirs (your word
 * of 2026-11-16). A list's path walks through a node's places outside the
 * Library first (`buildAncestorPaths`), so it reaches the Library only
 * through a page with no other place. A path that is the Library alone, a
 * node the Library holds itself, draws nothing.
 *
 * `shown`: what a crumb shows for its node (`useShownText`, backlog #1641),
 * each formula in its sentence as its value; its text as written without.
 *
 * `libraryAlone`: a path that is the Library alone names it. The Trash's
 * own rule (the user's answer of 2026-11-15): an entry says where it was
 * deleted from, and where Restore puts it back.
 *
 * A path in someone's node starts with Network and their name (your word of
 * 2026-12-29: icon, name, node). `node`: the row the path is of, which may be
 * the shared node itself.
 */
export function pathCrumbs(
  ancestors: AncestorEntry[],
  { libraryAlone = false, shown = (_id, text) => text, node }: { libraryAlone?: boolean; shown?: ShownText; node?: string | undefined } = {},
): PathCrumb[] {
  const crumbs = ancestors.flatMap((a, index) => {
    if (a.blockId === SHARED_BLOCK_ID) {
      const author = sharedAuthor(ancestors[index + 1]?.blockId ?? node)
      return author === null ? [] : [{ index, blockId: a.blockId, label: NETWORK }, { index, blockId: `person:${author}`, label: author }]
    }
    return isLeftOutOfPath(a.blockId)
      ? []
      : [{
          index,
          blockId: a.blockId,
          label: ANCHOR_LABELS[a.blockId] ?? (shown(a.blockId, formatBlockLabel(a.content, ancestors.slice(0, index)), a.content).trim() || '…'),
        }]
  })
  const onlyLibrary = crumbs.length === 1 && present(crumbs[0]).blockId === LIBRARY_BLOCK_ID
  return onlyLibrary && !libraryAlone ? [] : crumbs
}

/**
 * Where a hoisted search result opens when it has one place besides the
 * search: through that place, as a jump does (`BlockBreadcrumbs.solePlace`),
 * the path stopping at the nearest node the Library holds. Null for a result
 * with several places or none, which keeps the trail through the search.
 */
export function resultSolePlace(crumbs: { solePlace?: string[]; solePathFrom?: number }): { stack: string[]; pathFrom: number } | null {
  if (crumbs.solePlace === undefined || crumbs.solePlace.length === 0) return null
  return { stack: crumbs.solePlace, pathFrom: crumbs.solePathFrom ?? 0 }
}
