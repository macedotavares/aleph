import { memo, useCallback, useMemo } from 'react'
import type { ClonedInEntry } from '@aleph/shared'
import { OutlineItem } from './OutlineItem.js'
import { listingRow } from '../lib/decoration.js'
import { EntryPath } from './Crumbs.js'
import { samePlaces } from '../lib/keep-rows.js'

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
function ClonedBlockEntryRow({
  entry,
  siblings,
  selfIndex,
  onHoist,
  onNavigateAbsolute,
}: ClonedBlockEntryProps) {
  const grandparentBlockId = entry.parent.placement.parentId ?? ''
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

  // The parent is a row as its list's read brings it (EA6): whole, with its
  // counts and facts, so it reads nothing for itself as it mounts.
  const parentItem = entry.parent

  // Pass the entire list of parent items as siblings so the OutlineItem's
  // keyboard nav (j/k, arrow keys) can traverse the section.
  const siblingItems = useMemo(() => siblings.map((s) => s.parent), [siblings])

  return (
    <div className="references-entry">
      <EntryPath ancestors={entry.ancestors} onNavigate={handleBreadcrumbClick} />
      <OutlineItem
        item={parentItem}
        parentBlockId={grandparentBlockId}
        grandparentBlockId={null}
        siblings={siblingItems}
        selfIndex={selfIndex}
        ancestorIds={ancestorIds}
        onHoist={handleHoist}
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

/** An entry renders again only when it changed, as a listed entry does (`ListedBlockEntry`). */
function sameEntryProps(prev: ClonedBlockEntryProps, next: ClonedBlockEntryProps): boolean {
  return (
    prev.entry === next.entry &&
    prev.selfIndex === next.selfIndex &&
    prev.onHoist === next.onHoist &&
    prev.onNavigateAbsolute === next.onNavigateAbsolute &&
    samePlaces(prev.siblings.map((s) => s.parent), next.siblings.map((s) => s.parent))
  )
}

export const ClonedBlockEntry = memo(ClonedBlockEntryRow, sameEntryProps)
