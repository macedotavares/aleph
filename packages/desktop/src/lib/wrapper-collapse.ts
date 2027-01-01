import { ANCHOR_BLOCK_IDS } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { recordConvertToClone } from '../services/history/index.js'
import type { BumpOptions } from '../services/data-version-bridge.js'
import { parseSoleLink } from './render-links.js'

// Anchors a wrapper can never be.
const PROTECTED_IDS = ANCHOR_BLOCK_IDS

// If the parent of a just-mutated row is a sole-link wrapper (own content is
// `[[id:X][label]]`) and the mutation left it with zero children, collapse it
// back into a placement of canonical X. This is the inverse direction of
// `reify_placement_to_wrapper` — together they implement Tana's dynamic
// wrapper/clone model: wrappers exist while there are local children, and
// collapse to placements when emptied.
//
// The collapse uses the existing `convert_to_clone` plumbing which already
// handles ensure-Library and dedupe at the parent. Any failure (canonical
// trashed, etc.) is swallowed — leaving the wrapper as a regular sole-link
// block is a benign fallback.
//
// `grandparentBlockId` and `bumpFn` are wired through so the caller doesn't
// have to know whether a collapse actually fired: when it does, we bump the
// *grandparent's* children topic, because the wrapper's row is what changed
// in that list (W trashed, replaced by a placement of X). Bumping the
// wrapper's own children topic is a no-op — those children are gone.
export async function maybeCollapseWrapper(
  parentBlockId: string | null,
  parentPlacementId: string | null,
  grandparentBlockId: string | null,
  bumpFn: (topics?: string[], afterNotify?: () => void, options?: BumpOptions) => void,
): Promise<void> {
  if (!parentBlockId || !parentPlacementId) return
  if (PROTECTED_IDS.has(parentBlockId)) return
  try {
    const parentBlock = await localDataService.getBlock(parentBlockId)
    const soleLink = parseSoleLink(parentBlock.content)
    if (!soleLink) return
    if (soleLink.id === parentBlockId) return // self-link — never collapse
    const remaining = await localDataService.getChildren(parentBlockId)
    if (remaining.length > 0) return
    const newPlacementId = await recordConvertToClone(parentPlacementId, parentBlockId, soleLink.id)
    // The row swaps from "wrapper W" to "placement of X", and the node's
    // other rows ask the clone rule again, as the change set says. The swap
    // is one row to the user: it neither leaves nor arrives.
    const swapped: BumpOptions = { swapped: [[parentPlacementId, newPlacementId]] }
    bumpFn(undefined, undefined, swapped)
  } catch {
    // why: stale parent / canonical trashed — leave the wrapper as-is.
  }
}
