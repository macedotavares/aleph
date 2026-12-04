import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export interface PortalTarget {
  // The block + a chosen placement, matching the shape <OutlineItem> needs.
  // When the block has multiple placements (clones), the first one returned
  // by getChildren(parent) is used — any is correct since edits are against
  // the canonical block id regardless.
  item: BlockWithPlacement
  // The parent block id of the chosen placement. Anchor blocks like Library
  // / Days / Properties have parentId === null, in which case this is null
  // and OutlineItem's children-fetch is skipped (no children for a root).
  parentBlockId: string
  // Ancestors of the linked block, used to seed OutlineItem's `ancestorIds`
  // and feed the cycle guard (avoids infinite recursion when the portal
  // links back into its own host's chain).
  ancestors: string[]
}

/**
 * Marks a placement this hook invented for a block that has none.
 *
 * Exported so a caller can tell a stand-in from a real placement before
 * attempting anything that writes to the placements table.
 */
export const UNPLACED_PREFIX = 'unplaced:'

export function isUnplacedPlacementId(id: string): boolean {
  return id.startsWith(UNPLACED_PREFIX)
}

export type PortalTargetState =
  | { status: 'loading' }
  | { status: 'ready'; target: PortalTarget }
  | { status: 'missing' }

// Loads the data needed to render an editable portal view of the block
// referenced by `linkId`. Re-fetches when the block or its children
// invalidate (so a change to the canonical block elsewhere is reflected
// in the portal too).
//
// Implementation note: the local data service has no single "get block +
// canonical placement" call, so we compose it from existing reads. Two
// round trips on portal open is fine — this is a user-driven, on-demand
// interaction.
export function usePortalTarget(linkId: string): PortalTargetState {
  const blockVersion = useTopicVersion(`block:${linkId}`)
  const [state, setState] = useState<PortalTargetState>({ status: 'loading' })
  // Captures the parent so we can subscribe to its children topic too —
  // when a sibling is added/removed/reordered next to the linked block,
  // its placement.position can change and we want the portal to refresh.
  const [parentBlockId, setParentBlockId] = useState<string | null>(null)
  const childrenVersion = useTopicVersion(
    parentBlockId === null ? 'children:__none__' : `children:${parentBlockId}`,
  )

  useEffect(() => {
    let cancelled = false
    // Don't flip back to `loading` on refetch. The effect re-runs whenever
    // `block:linkId` or the parent's children topic bumps — including the
    // 300ms autosave cycle that fires while the user is editing the portal's
    // row. Resetting `state` to `loading` mid-edit unmounts the editing
    // OutlineItem (PortalView renders the loading branch instead) and
    // steals focus the moment the new fetch resolves. Keep the current
    // state until the next ready snapshot lands; the brief stale window
    // is invisible because we're updating to the same block.
    void (async () => {
      try {
        const [block, ancestors] = await Promise.all([
          localDataService.getBlock(linkId),
          localDataService.getBlockAncestors(linkId),
        ])
        // Last ancestor is the parent; empty means a root block (parentId
        // is null in Placement). getChildren accepts null and returns all
        // top-level placements.
        const parentId: string | null =
          ancestors.length > 0 ? (ancestors[ancestors.length - 1] ?? null) : null
        const siblings = await localDataService.getChildren(parentId)
        const item = siblings.find((s) => s.block.id === linkId)
        if (cancelled) return
        if (!item) {
          // The block exists but sits in no outline. That is ordinary, not
          // broken: a block used as somebody's property value has no
          // placement at all, and a real workspace here holds 139 of them
          // against 2 blocks that are genuinely unplaced. Treating the whole
          // population as missing made an Alt+click peek flash open and
          // vanish, with no way to read what the link pointed at.
          //
          // So render it against a stand-in placement. The id is derived from
          // the block so it stays stable across the refetches this effect
          // does, and prefixed so it can never be mistaken for, or collide
          // with, a real placement uuid. Structural edits (drag, indent) have
          // nothing to act on here, which is correct — there is no position
          // in the outline to change.
          setParentBlockId(parentId)
          setState({
            status: 'ready',
            target: {
              item: {
                block,
                placement: {
                  id: `${UNPLACED_PREFIX}${linkId}`,
                  blockId: linkId,
                  parentId,
                  position: '',
                  createdAt: block.createdAt,
                  isReference: false,
                },
                // No outline rendering, so no placement to count. The
                // reference badge reads `referenceCount - 1` and hides
                // itself at zero, which is the honest result: this peek is
                // not one of the block's renderings.
                placementCount: 0,
                referenceCount: 0,
              },
              parentBlockId: parentId ?? '',
              ancestors,
            },
          })
          return
        }
        // Carry over fields from the freshly-loaded block in case the
        // children query was served from a slightly older snapshot.
        const merged: BlockWithPlacement = { ...item, block }
        setParentBlockId(parentId)
        setState({
          status: 'ready',
          target: {
            item: merged,
            parentBlockId: parentId ?? '',
            ancestors,
          },
        })
      } catch {
        // why: a target that can't be read shows as missing.
        if (cancelled) return
        setState({ status: 'missing' })
      }
    })()
    return () => {
      cancelled = true
    }
    // childrenVersion participates so a refresh re-runs the load. The
    // parent topic itself is derived from the last load, so we need both
    // to be deps for full reactivity.
  }, [linkId, blockVersion, childrenVersion])

  return state
}
