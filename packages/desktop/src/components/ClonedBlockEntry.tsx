import { useCallback, useEffect, useState } from 'react'
import { TRAIL_KIND, type ClonedInEntry, type BlockWithPlacement } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { trailStep, type TrailStep } from '../lib/trail-walk.js'
import { dayContextFromAncestors } from '../lib/calendar.js'
import { OutlineItem } from './OutlineItem.js'
import { listingRow } from '../lib/decoration.js'
import { EntryPath } from './Crumbs.js'

interface ClonedBlockEntryProps {
  entry: ClonedInEntry
  siblings: ClonedInEntry[]
  selfIndex: number
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

/**
 * Where `blockId` sits on the trail `trailId`, or null when `trailId` is no
 * trail (TR1). Asked again when the trail's stops change.
 */
function useTrailPlace(trailId: string | null, blockId: string): TrailStep | null {
  const version = useTopicVersion(`children:${trailId}`)
  const [step, setStep] = useState<TrailStep | null>(null)
  useEffect(() => {
    if (trailId === null) {
      setStep(null)
      return
    }
    let cancelled = false
    localDataService
      .getChildren(trailId)
      .then((children) => { if (!cancelled) setStep(trailStep(children.map(c => c.block.id), blockId)) })
      .catch(() => { if (!cancelled) setStep(null) })
    return () => { cancelled = true }
  }, [trailId, blockId, version])
  return step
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

  // A junction (TR1, docs/plans/trails.md): the place is a stop on a trail.
  // The trail's row says which stop, and the chip opens the node with that
  // trail in the view, so its bar appears: the stop's path is the entry's,
  // through the trail. It is the page's own node, opened under another path,
  // so it navigates by the path, as a crumb on the entry does; a hoist of
  // the node on screen would do nothing.
  const isTrail = entry.parentBlock.kind === TRAIL_KIND
  const place = useTrailPlace(isTrail ? entry.parentBlock.id : null, entry.clonedBlockId)
  const junction = place === null ? undefined : [
    <button
      key="junction"
      type="button"
      className="chip chip--muted row-inline-chip trail-junction-chip"
      title="Open it here, on this trail"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation()
        onNavigateAbsolute(entry.clonedBlockId, [...ancestorIds, entry.parentBlock.id])
      }}
    >
      {place.position} of {place.count}
    </button>,
  ]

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
      <EntryPath ancestors={entry.ancestors} onNavigate={handleBreadcrumbClick} />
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
        decorationOverrides={junction === undefined ? listingRow({ editors: true }) : { ...listingRow({ editors: true }), trailingChips: junction }}
      />
    </div>
  )
}
