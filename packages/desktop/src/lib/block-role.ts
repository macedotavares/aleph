// Computes the view-layer role for a block — the discriminator that
// drives the row primitive's default decoration set. See `BlockRole`
// in `@aleph/shared` for the type and the detection-priority comment.
//
// Pure function: given a block, its placement, and its ancestor IDs
// (root → parent order; the block itself is NOT included), returns
// the role. No I/O, no React.

import type { Block, BlockKind, BlockRole, Placement } from '@aleph/shared'
import {
  FIELDS_KIND,
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
} from '@aleph/shared'

const ANCHOR_ROLE: Record<string, Extract<BlockRole, { role: 'anchor' }>> = {
  [ROOT_BLOCK_ID]: { role: 'anchor', anchor: 'root' },
  [LIBRARY_BLOCK_ID]: { role: 'anchor', anchor: 'library' },
  [DAYS_BLOCK_ID]: { role: 'anchor', anchor: 'days' },
  [TAGS_BLOCK_ID]: { role: 'anchor', anchor: 'tags' },
  [PROPERTIES_BLOCK_ID]: { role: 'anchor', anchor: 'properties' },
}

export function getBlockRole(
  block: Pick<Block, 'id' | 'kind'>,
  placement: Pick<Placement, 'parentId'> | null,
  ancestorIds: string[],
  /**
   * The kind of the block this row is rendered under, when the caller knows
   * it. A property definition CLONED into a tag's `Fields` container is the
   * same block as the one under the Properties anchor, so it has to surface
   * the same editors — which is the point of the whole shape. Its placement
   * parent is the container, so the anchor check alone cannot see it.
   */
  parentKind?: BlockKind | null,
): BlockRole {
  // 1. Anchor — by hardcoded ID.
  const asAnchor = ANCHOR_ROLE[block.id]
  if (asAnchor) return asAnchor

  // 2. Search — by data-layer kind.
  if (block.kind === 'search') return { role: 'search' }

  // 3. Calendar — DAYS_BLOCK_ID appears in the ancestor chain.
  //    Depth from Days determines year/month/day: parent of a year is Days,
  //    parent of a month is a year, parent of a day is a month.
  //    Ancestors come in root → parent order, so the index of Days tells
  //    us how many levels above this block Days sits.
  const daysIndex = ancestorIds.indexOf(DAYS_BLOCK_ID)
  if (daysIndex !== -1) {
    const depthBelowDays = ancestorIds.length - daysIndex
    if (depthBelowDays === 1) return { role: 'calendar', depth: 'year' }
    if (depthBelowDays === 2) return { role: 'calendar', depth: 'month' }
    if (depthBelowDays === 3) return { role: 'calendar', depth: 'day' }
    // Deeper than day — treat children of a day as regular.
  }

  // 4. Property definition — under the Properties anchor, or cloned into a
  //    tag's `Fields` container. Both are the same block, and the rule is
  //    that the same block surfaces the same affordances wherever it appears.
  if (placement?.parentId === PROPERTIES_BLOCK_ID || parentKind === FIELDS_KIND) {
    return { role: 'property-definition' }
  }

  // 5. Default.
  return { role: 'regular' }
}
