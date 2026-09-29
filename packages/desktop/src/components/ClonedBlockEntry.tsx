import { useCallback } from 'react'
import type { ClonedInEntry, BlockWithPlacement } from '@aleph/shared'
import { ANCHOR_LABELS, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { dayContextFromAncestors, formatDayNodeLabel } from '../lib/calendar.js'
import { OutlineItem } from './OutlineItem.js'
import { listingRow } from '../lib/decoration.js'
import { Icon } from './Icon.js'

// The anchors' names, one map for the app (`@aleph/shared`).
const ROOT_LABELS = ANCHOR_LABELS

interface ClonedBlockEntryProps {
  entry: ClonedInEntry
  siblings: ClonedInEntry[]
  selfIndex: number
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

// Renders one "Cloned in" entry. We surface the *parent* block (where
// the clone lives) — not the clone itself, which the hoisted view
// already shows. Breadcrumbs lead up to the grandparent; the parent is
// rendered as a regular OutlineItem so the user can edit it and expand
// to see the clone in its native context.
export function ClonedBlockEntry({
  entry,
  siblings,
  selfIndex,
  onHoist,
  onNavigateAbsolute,
}: ClonedBlockEntryProps) {
  const grandparentBlockId = entry.parentPlacement.parentId ?? ''
  const ancestorIds = entry.ancestors.map((a) => a.blockId)

  const handleBreadcrumbClick = useCallback(
    (index: number) => {
      const target = entry.ancestors[index]
      if (!target) return
      const path = entry.ancestors.slice(0, index).map((a) => a.blockId)
      onNavigateAbsolute(target.blockId, path)
    },
    [entry.ancestors, onNavigateAbsolute],
  )

  // OutlineItem invokes onHoist with `ancestorIds` it expects to be
  // relative to the current hoist (the outliner concatenates them onto
  // hoistStack). Reference entries already carry an absolute path, so
  // route the call through the `fullPath` channel — see ListedBlockEntry
  // for the same dance.
  const handleHoist = useCallback(
    (blockId: string, _relativeAncestors: string[], fullPath?: string[]) => {
      onHoist(blockId, [], fullPath ?? _relativeAncestors)
    },
    [onHoist],
  )

  const parentItem: BlockWithPlacement = {
    block: entry.parentBlock,
    placement: entry.parentPlacement,
    placementCount: entry.parentPlacementCount,
    referenceCount: entry.parentReferenceCount,
  }

  // Pass the entire list of parent items as siblings so the OutlineItem's
  // keyboard nav (j/k, arrow keys) can traverse the section. The actual
  // BlockWithPlacement shape is what OutlineItem expects.
  const siblingItems: BlockWithPlacement[] = siblings.map((s) => ({
    block: s.parentBlock,
    placement: s.parentPlacement,
    placementCount: s.parentPlacementCount,
    referenceCount: s.parentReferenceCount,
  }))

  // If the parent block (the row OutlineItem renders) is itself a day node,
  // pass calendar context so it shows "Friday, 1 May" instead of just "1".
  const parentDayContext = dayContextFromAncestors(entry.ancestors)
  const parentIsDayNode =
    parentDayContext != null && /^\d+$/.test(entry.parentBlock.content.trim())
  const parentCalendarMeta = parentIsDayNode ? parentDayContext : null

  return (
    <div className="references-entry">
      {entry.ancestors.length > 0 && (
        <nav className="references-entry-breadcrumb">
          {entry.ancestors.map((ancestor, i) => {
            const dayLabel = formatDayNodeLabel(
              ancestor.content,
              entry.ancestors.slice(0, i),
            )
            const label = ROOT_LABELS[ancestor.blockId]
              ?? dayLabel
              ?? contentToPlainText(ancestor.content || '…')
            const truncated = label.length > 30 ? label.slice(0, 30) + '…' : label
            return (
              <span key={ancestor.blockId} className="breadcrumb-segment">
                <button
                  className="references-entry-breadcrumb-crumb"
                  onClick={() => handleBreadcrumbClick(i)}
                  title={label}
                >
                  {truncated}
                </button>
                <span className="references-entry-breadcrumb-sep"><Icon name="chevron_right" size={12} /></span>
              </span>
            )
          })}
        </nav>
      )}
      <OutlineItem
        item={parentItem}
        parentBlockId={grandparentBlockId}
        grandparentBlockId={null}
        siblings={siblingItems}
        selfIndex={selfIndex}
        ancestorIds={ancestorIds}
        onHoist={handleHoist}
        calendarMeta={parentCalendarMeta}
        disableMorph
        // `editors: true`, for the same reason as `ListedBlockEntry`. The
        // claim that this "renders nothing under the row" was false twice
        // over: `OutlineItem` renders children regardless of `editors`, and
        // a "Cloned in" entry's parent block has at least one child BY
        // CONSTRUCTION — the clone the panel was opened from.
        decorationOverrides={listingRow({ editors: true })}
      />
    </div>
  )
}
