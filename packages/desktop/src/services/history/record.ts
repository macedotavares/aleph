import type { BlockWithPlacement, PromotedAdhocKey } from '@aleph/shared'
import type { LocalDataService } from '../local-data-service.js'
import { historyStore } from './history-store.js'
import { bridgeBump } from '../data-version-bridge.js'

/**
 * Helpers for mutations whose inverse needs pre-state that the data-service
 * decorator can't read on its own (no get-by-id endpoint). Callers already
 * know the pre-state, so they pass it explicitly here.
 *
 * All helpers operate on the raw service so the underlying call doesn't
 * double-record. The inverse-state arguments are baked into a typed Command
 * that the history store later replays.
 */

let raw: LocalDataService | null = null

export function setRawForRecord(svc: LocalDataService) {
  raw = svc
}

function svc(): LocalDataService {
  if (!raw) throw new Error('record helpers used before raw service was set')
  return raw
}

export async function recordMovePlacement(
  placementId: string,
  oldParentId: string | null,
  oldPos: string,
  newParentId: string | null,
  newPos: string,
): Promise<void> {
  await svc().movePlacement(placementId, newParentId, newPos)
  historyStore.run({
    kind: 'movePlacement',
    placementId,
    oldParentId,
    oldPos,
    newParentId,
    newPos,
  })
}

export async function recordRemovePlacement(
  placementId: string,
  blockId: string,
  parentId: string | null,
  position: string,
): Promise<void> {
  await svc().removePlacement(placementId)
  historyStore.run({
    kind: 'removePlacement',
    placementId,
    blockId,
    parentId,
    position,
  }, blockId)
  // Bump the target block's topic — renderingCount just dropped by one.
  // Subscribers (pill-mode value cells, clone-bullet bullets) need to
  // re-fetch so a demoted clone returns to its singleton appearance.
  bridgeBump([`block:${blockId}`])
}

/**
 * Smart "delete this row" for the last placement of a block. When the block
 * is referenced from elsewhere — a property value (`block_property_values`),
 * an inline mention, or another placement — only the placement is removed and
 * the block survives as a private orphan. When this placement is the block's
 * last reference, the block is trashed (existing semantics).
 *
 * Without this split, deleting the sole Library placement of a block that is
 * also bound as a property value left an orphan placement row in the DB
 * (trash inserts don't cascade to placements) and the property field kept
 * rendering a clone-bullet because get_placement_count still returned 1.
 */
export async function recordDeletePlacementOrTrash(
  placementId: string,
  blockId: string,
  parentId: string | null,
  position: string,
): Promise<void> {
  const refCount = await svc().getReferenceCount(blockId)
  if (refCount > 1) {
    await recordRemovePlacement(placementId, blockId, parentId, position)
  } else {
    // Raw call so the recorded-service decorator doesn't auto-push (we own
    // the history entry here). Without this manual push, undo had no entry
    // to invert — the block was lost forever. Symptomatic surface: marquee
    // delete of a Library row with no other references.
    await svc().trashBlock(blockId)
    historyStore.run({ kind: 'trashBlock', blockId }, blockId)
    bridgeBump([`block:${blockId}`])
  }
}

/**
 * Delete a tag, and record the inverse.
 *
 * One service call does the work in one transaction; the commands are pushed
 * afterwards as already-applied, the same shape `recordDeletePlacementOrTrash`
 * uses. No new `Command` kind is needed — the store already inverts every
 * piece of a tag delete:
 *
 *   removeTagProperty → addTagProperty   (re-seeds the per-block rows,
 *                                         flipping 'trashed' back to 'tag')
 *   removeTag         → addTag
 *   trashBlock        → restoreBlock
 *
 * The ORDER is load-bearing. Undo replays inverses in reverse, so pushing
 * bindings → carriers → tag block means undo runs restore → re-tag → re-bind.
 * `addTagProperty` seeds rows on blocks that CURRENTLY carry the tag, so the
 * tags have to be back before the bindings are; the other order silently
 * restores a schema onto nothing.
 */
export async function recordDeleteTag(tag: string): Promise<void> {
  const removed = await svc().deleteTag(tag)
  await historyStore.batch(`delete-tag-${tag}`, async () => {
    for (const propertyId of removed.bindings) {
      historyStore.run({ kind: 'removeTagProperty', tag, propertyId })
    }
    for (const blockId of removed.carriers) {
      historyStore.run({ kind: 'removeTag', blockId, tag })
    }
    if (removed.tagBlockId !== null) {
      historyStore.run({ kind: 'trashBlock', blockId: removed.tagBlockId }, removed.tagBlockId)
    }
  }, removed.tagBlockId)
  bridgeBump()
}

export async function recordRemovePropertyValue(
  valueId: string,
  propertyId: string,
  value: string,
  refBlockId: string | null,
): Promise<void> {
  await svc().removePropertyValue(valueId)
  historyStore.run({
    kind: 'removePropertyValue',
    valueId,
    propertyId,
    value,
    refBlockId,
  })
}

export async function recordReorderPropertyValues(
  propertyId: string,
  before: string[],
  after: string[],
): Promise<void> {
  await svc().reorderPropertyValues(propertyId, after)
  historyStore.run({
    kind: 'reorderPropertyValues',
    propertyId,
    before,
    after,
  })
}

export async function recordRebindPropertyValueRef(
  valueId: string,
  oldRefBlockId: string | null,
  oldLabel: string,
  newRefBlockId: string,
  newLabel: string,
): Promise<void> {
  await svc().rebindPropertyValueRef(valueId, newRefBlockId, newLabel)
  historyStore.run({
    kind: 'rebindPropertyValueRef',
    valueId,
    oldRefBlockId,
    oldLabel,
    newRefBlockId,
    newLabel,
  })
}

/**
 * Reify-placement-to-wrapper: swap a placement that points at canonical X to
 * point at a fresh wrapper block W with content `[[id:X][label]]`. Returns
 * the new wrapper so callers can use its block id as the parent of the child
 * they're about to create. Pre-state is captured so undo can collapse W back
 * into a placement of X via the existing `convert_to_clone` path.
 */
export async function recordReifyPlacementToWrapper(
  placementId: string,
  canonicalBlockId: string,
  libraryPosition: string,
): Promise<BlockWithPlacement> {
  const result = await svc().reifyPlacementToWrapper(placementId)
  historyStore.run({
    kind: 'reifyPlacementToWrapper',
    placementId,
    canonicalBlockId,
    wrapperBlockId: result.block.id,
    libraryPosition,
  }, result.block.id)
  return result
}

/**
 * Set a block's note as its own undo step (O6). Used where a note changes as
 * part of a structural action, such as a merge joining two notes; typing in a
 * note is recorded by the note run in text-edit-coalesce.
 */
export async function recordSetBlockNote(blockId: string, before: string, after: string): Promise<void> {
  const stored = await svc().setBlockNote(blockId, after)
  historyStore.run({ kind: 'setBlockNote', blockId, before, after: stored }, blockId)
}

/**
 * Convert-to-clone: trashes the container block and adds a placement of the
 * referenced block at the container's slot. Pre-state is captured here so
 * undo can restore the container and peel off the new placement. The Rust
 * call returns the new placement; library placement (if newly added by Rust)
 * persists as a clone reference — undo doesn't try to remove it.
 */
export async function recordConvertToClone(
  containerPlacementId: string,
  containerBlockId: string,
  referencedBlockId: string,
  libraryPosition: string,
): Promise<void> {
  const result = await svc().convertToClone(
    containerPlacementId,
    referencedBlockId,
    libraryPosition,
  )
  // The result placement may be a brand-new row at the container's slot or a
  // pre-existing placement under the same parent that the Rust side reused.
  // We can't distinguish without an extra read; treat as created for undo and
  // rely on stale-entry tolerance if the placement turns out to still be in
  // active use (removePlacement will fail and replay skips it).
  historyStore.run({
    kind: 'convertToClone',
    containerPlacementId,
    containerBlockId,
    referencedBlockId,
    newPlacementId: result.placement.id,
    newPlacementWasCreated: true,
    libraryPlacementId: null,
    libraryPlacementWasCreated: false,
    libraryPosition,
  }, containerBlockId)
  // The referenced block just gained a rendering — bump its topic so
  // subscribers tracking its renderingCount (e.g. property-value cells
  // deciding pill mode) update without waiting for a view change.
  bridgeBump([`block:${referencedBlockId}`])
}

/**
 * "Turn into property" on an ad-hoc key, and record the inverse. Returns the
 * receipt so the caller can open the new property's settings.
 */
export async function recordPromoteAdhocKey(key: string): Promise<PromotedAdhocKey> {
  const receipt = await svc().promoteAdhocKey(key)
  historyStore.run({ kind: 'promoteAdhocKey', receipt }, receipt.definitionId)
  bridgeBump()
  return receipt
}

/**
 * "Add to #tag fields" from a block's properties: bind the property to the
 * tag, turning an ad-hoc key into a property first, as one undo step.
 * `addTagProperty` seeds the property's row on every block carrying the tag.
 */
export async function recordAddToTagFields(
  tag: string,
  property: { propertyId: string } | { adhocKey: string },
): Promise<void> {
  await historyStore.batch(`add-to-fields-${tag}`, async () => {
    const propertyId =
      'propertyId' in property
        ? property.propertyId
        : (await recordPromoteAdhocKey(property.adhocKey)).definitionId
    await svc().addTagProperty(tag, propertyId)
    historyStore.run({ kind: 'addTagProperty', tag, propertyId })
  }, null)
  bridgeBump()
}
