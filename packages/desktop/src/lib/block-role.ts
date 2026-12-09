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
  FORMULA_KIND,
  dateBlockLabel,
  ROOT_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
} from '@aleph/shared'

const ANCHOR_ROLE: Record<string, Extract<BlockRole, { role: 'anchor' }>> = {
  [ROOT_BLOCK_ID]: { role: 'anchor', anchor: 'root' },
  [HOME_BLOCK_ID]: { role: 'anchor', anchor: 'home' },
  [LIBRARY_BLOCK_ID]: { role: 'anchor', anchor: 'library' },
  [DAYS_BLOCK_ID]: { role: 'anchor', anchor: 'days' },
  [TAGS_BLOCK_ID]: { role: 'anchor', anchor: 'tags' },
  [PROPERTIES_BLOCK_ID]: { role: 'anchor', anchor: 'properties' },
}

/** A year, month or day of the Calendar, by how far below Days the chain puts it; null elsewhere, and deeper than a day (children of a day are regular). */
function calendarRole(ancestorIds: string[]): BlockRole | null {
  const daysIndex = ancestorIds.indexOf(DAYS_BLOCK_ID)
  if (daysIndex === -1) return null
  const depthBelowDays = ancestorIds.length - daysIndex
  if (depthBelowDays === 1) return { role: 'calendar', depth: 'year' }
  if (depthBelowDays === 2) return { role: 'calendar', depth: 'month' }
  if (depthBelowDays === 3) return { role: 'calendar', depth: 'day' }
  return null
}

export function getBlockRole(
  block: Pick<Block, 'id' | 'kind'> & { content?: string },
  placement: Pick<Placement, 'parentId'> | null,
  ancestorIds: string[],
  /**
   * The kind of the block this row is rendered under, when the caller knows
   * it. Kept for surfaces that have it; `isPropertyDefinition` below is the
   * reliable answer and does not depend on where the row is rendered.
   */
  parentKind?: BlockKind | null,
  /**
   * Whether this block IS a property definition — a fact about the block,
   * from `PropertyDefinitionsContext`.
   *
   * The two positional checks below are a fallback for callers that have no
   * context (tests, and `getBlockRole`'s pure-function contract). They were
   * the ONLY test until 2026-09-24, and an audit found seven surfaces where
   * a definition renders at neither position — a references entry, a portal,
   * a hoisted title, a clone that acquired a Library placement — and so came
   * out `role: 'regular'`, losing its settings rows and its bullet.
   */
  isPropertyDefinition?: boolean,
): BlockRole {
  // 1. Anchor — by hardcoded ID.
  const asAnchor = ANCHOR_ROLE[block.id]
  if (asAnchor) return asAnchor

  // 2. Search — by data-layer kind.
  if (block.kind === 'search') return { role: 'search' }

  // 3. Code (C3) — by data-layer kind too: a code block is one wherever it
  //    sits.
  if (block.kind === 'code') return { role: 'code' }

  // 3a. Quote (MD2) — by data-layer kind, wherever it sits: a clipping
  //     from a PDF, or a quote made by hand.
  if (block.kind === 'quote') return { role: 'quote' }

  // 3a'. Formula (FX2) — by data-layer kind, wherever it sits: its text
  //      works out a value, shown at rest in place of the formula.
  if (block.kind === FORMULA_KIND) return { role: 'formula' }

  // 3b. A Date value's own block (DT1): its whole text is the active Org
  //     stamp the file keeps. It reads as the cell shows it, read-only: the
  //     value is changed through the picker on its holder.
  if (block.content !== undefined && dateBlockLabel(block.content) !== null) return { role: 'date-value' }

  // 4. Calendar — DAYS_BLOCK_ID appears in the ancestor chain.
  //    Depth from Days determines year/month/day: parent of a year is Days,
  //    parent of a month is a year, parent of a day is a month.
  //    Ancestors come in root → parent order, so the index of Days tells
  //    us how many levels above this block Days sits.
  const calendar = calendarRole(ancestorIds)
  if (calendar !== null) return calendar

  // 5. Property definition. When the caller knows whether the block is one,
  //    that answer is final. Position is only a guess, and guessing true is
  //    how a row created under Properties — or typed in `Fields` before it
  //    bound — drew the "has hidden settings" bullet and then opened into
  //    nothing.
  if (isPropertyDefinition !== undefined) {
    if (isPropertyDefinition) return { role: 'property-definition' }
  } else if (placement?.parentId === PROPERTIES_BLOCK_ID || parentKind === FIELDS_KIND) {
    return { role: 'property-definition' }
  }

  // 6. Default.
  return { role: 'regular' }
}
