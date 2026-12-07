
import { pluckGet, rawAll } from './sql-rows.js'
// Re-exported for the files the save path holds, until step 7 (seam 12):
// document/devices.test.ts, document/merge-upkeep.ts, org-sync/load.ts,
// org-sync/load-files.ts, org-sync/reload.ts and the org-sync tests
// fields-are-schema, pipeline-perf, reload, reload-drawer-keys,
// statements-once, tag-authoring, tag-containers and tag-integrity.
export { ensureTagContainer, getTagContainer, syncTagTemplate } from './tag-blocks.js'
// Re-exported for the tests the save path holds, until step 7 (seam 13):
// document/devices.test.ts and the org-sync tests kept-index, org-writer,
// pipeline-perf, snapshot, statements-once, tag-containers and
// tag-integrity.
export { addTagProperty, removeTagProperty } from './tag-schema.js'
// Re-exported for the files the save path holds, until step 7 (seam 14).
export { createBlock, setBlockNote, setTaskState, updateBlock } from './block-edits.js'
// Re-exported for the files the save path holds, until step 7 (seam 15).
export { addTag, deleteTag, getTagUsage, removeTag, renameTag } from './tag-edits.js'
// Re-exported for the tests the save path holds, until step 7 (seam 11):
// document/devices.test.ts, document/document.test.ts and the org-sync
// tests adhoc-properties, datetime, kept-index, pipeline-perf,
// properties-outline, property-values-roundtrip, reload, reserved-keys,
// snapshot, tag-integrity, task-repeat and trash-render.
export { addPropertyValue, getBlockProperties, hideBlockField, rebindPropertyValueRef, removePropertyValue } from './block-properties.js'
// Re-exported for the tests the save path holds, until the split's step 7
// (docs/plans/split-blocks.md, seam 9): document/devices.test.ts and the
// org-sync tests adhoc-properties, field-candidates, kept-index,
// options-from-search, properties-anchor, properties-outline,
// property-value-modes, snapshot, statements-once and tag-integrity.
export {
  createPropertyDefinition,
  deletePropertyDefinition,
  getOptionsContainer,
  getPropertyDefinition,
  getPropertyDefinitions,
  updatePropertyDefinition,
} from './property-definitions.js'
// Re-exported for the org-sync tests the save path holds, until step 7 (seam
// 10): adhoc-properties, field-candidates, fields-are-schema,
// properties-anchor and tag-integrity.
export { bindTypedFieldRow, searchFieldCandidates, unbindTypedFieldRow } from './typed-field-rows.js'
export { rewriteFilterField } from './query-rewrite.js'
// Re-exported for the files the save path holds, until step 7 (seam 3):
// document/applier.ts, document/devices.test.ts, document/document.test.ts
// and the org-sync tests calendar-times, kept-index, org-writer and snapshot.
export { getOrCreateDate } from './calendar-dates.js'
import type {
  Block,
  ContentKind,
} from '@aleph/shared'
import {
  flattenOrgLabel,
} from '@aleph/org'
import { notCode } from './code-blocks.js'
import { readNames } from './names.js'
import { getBlockView } from './views.js'
import { AppError, type Ctx } from './context.js'
import { batchPlaceCounts } from './clone-rule.js'
import { batchTaggedCounts, batchUnlistedPlacements, countBlockMentions } from './placements.js'
import { tagsAtOrBelow } from './tag-lineage.js'
import { fieldCount, firstLiveFieldHolder } from './node-places.js'

/**
 * Count visible "renderings" of this block: outline placements +
 * property-value references. Drives the clone-bullet decision in both
 * outline rows and property-value rows: a block with `> 1` rendering is
 * rendered as a diamond (one of multiple); `<= 1` rendering stays round
 * (this is the only rendering, or an unplaced/private orphan). Mentions
 * are excluded — they're inline links that don't render the block's
 * structure, so they don't make the block a clone in the bullet sense.
 */
export function getRenderingCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  return placements + propRefs
}

/**
 * The places an edit to this block reaches, as the clone rule counts them
 * (`batchPlaceCounts`, docs/plans/exact-clones.md, revised 2026-11-19): its
 * rows, the stand-ins naming it and the fields that hold it, its Library
 * entry and its pins left out. Drives the "editing in N places" warning,
 * so a node with one place doesn't warn, and a value's diamond: a node with
 * two or more places draws one beside each value that holds it.
 */
export function getPlaceCount(ctx: Ctx, id: string): number {
  return batchPlaceCounts(ctx, [id]).get(id)?.places ?? 0
}

/**
 * Count placements that anchor this block somewhere in the tree. Used to
 * drive the property-value clone-bullet decision: a value pointing to a
 * block with `>= 1` placement is shared with the rest of the workspace
 * (a clone-display); orphan targets stay round.
 */
export function getPlacementCount(ctx: Ctx, id: string): number {
  return (
    pluckGet<number>(ctx.db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  )
}

/**
 * Total references to a block: outline placements + appearances as a
 * property value + inline mentions in other blocks. Used by property-value
 * rows (which don't get the count from a listing query) to render the
 * reference badge.
 */
export function getReferenceCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  const mentions = countBlockMentions(ctx, id)
  // What References lists: its Library entry and its pin never are
  // (`batchUnlistedPlacements`), and a tag's carriers are
  // (`batchTaggedCounts`).
  const unlisted = batchUnlistedPlacements(ctx, [id]).get(id) ?? 0
  const tagged = batchTaggedCounts(ctx, [id]).get(id) ?? 0
  return placements + propRefs + mentions + tagged - unlisted
}

/**
 * For a node with no row of its own, which lives in a field: the node whose
 * field holds it, the first of them out of the Trash, so the UI can go to
 * where it shows. Null when no live node's field holds it.
 */
export function findPropertyOwner(ctx: Ctx, blockId: string): string | null {
  return firstLiveFieldHolder(ctx.db, blockId)
}

/**
 * Which of `ids` the index holds. A page asks it after a reload: a node an
 * edit outside Aleph deleted is gone, and a view on it moves up its path
 * (`settledView`, the renderer's navigation).
 */
export function existingBlocks(ctx: Ctx, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return ctx.db
    .prepare('SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(JSON.stringify(ids)) as string[]
}

export function getBlock(ctx: Ctx, id: string): Block {
  const row = rawAll(
    ctx.db,
    'SELECT id, content, type, created_at, updated_at, kind, note, task_state, code_header, aliases, clip_place, clip_document, closed_at FROM blocks WHERE id = ?',
    id,
  )[0]
  if (row === undefined) {
    throw AppError.notFound(id)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }
  const note = row[6] as string
  if (note !== '') block.note = note
  const task = row[7] as string | null
  if (task === 'todo' || task === 'done') block.task = task
  const closedAt = row[12] as number | null
  if (task === 'done' && closedAt !== null) block.closedAt = closedAt
  const codeHeader = row[8] as string | null
  if (codeHeader !== null && codeHeader !== '') block.codeHeader = codeHeader
  // A clipping's place (MD2) and its PDF (MD2b).
  const clipPlace = row[10] as string | null
  if (clipPlace !== null && clipPlace !== '') block.clipPlace = clipPlace
  const clipDocument = row[11] as string | null
  if (clipDocument !== null && clipDocument !== '') block.clipDocument = clipDocument
  // Its other names (docs/plans/other-names.md).
  const aliases = readNames(row[9] as string | null)
  if (aliases.length > 0) block.aliases = aliases
  // How the list under it shows (V1, docs/plans/views.md).
  const view = getBlockView(ctx.db, id)
  if (view !== null) block.view = view
  return block
}
