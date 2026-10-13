// A tag holds its `Fields` and `Template` containers, and nothing else.
//
// A tag has its Fields from the start (Miguel's answer of 2026-10-13), and a
// plain row under a tag goes into its Template, made by the first row it
// takes (docs/plans/tag-property-creation.md, C1 labelled add rows, C2). No
// row becomes a container by its name or by a menu: that was C3, for tags
// made before Fields came with every tag, and it went with them
// (docs/plans/no-legacy-paths.md).
import type {
  AddedTagSlotRow,
  BlockWithPlacement,
  SettledTagChild,
  TagContainerKind,
} from '@aleph/shared'
import { TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import {
  createBlock,
  ensureTagContainer,
  getTagContainer,
  syncTagTemplate,
} from './blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { isPropertyDefinition } from './properties-anchor.js'
import { cascadeTrashTemplateCopies } from './trash.js'

interface PlacementRow {
  id: string
  parent_id: string
  position: string
}

function tagName(ctx: Ctx, tagBlockId: string): string | null {
  const row = ctx.db
    .prepare(
      'SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id ' +
        'WHERE b.id = ? AND p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash)',
    )
    .pluck()
    .get(tagBlockId, TAGS_BLOCK_ID) as string | undefined
  return row === undefined || row === '' ? null : row
}

/** Is `blockId` a live tag block — a named direct child of the Tags anchor? */
export function isTagBlock(ctx: Ctx, blockId: string): boolean {
  return tagName(ctx, blockId) !== null
}

function placementOf(ctx: Ctx, blockId: string, parentId: string): PlacementRow {
  const row = ctx.db
    .prepare('SELECT id, parent_id, position FROM placements WHERE block_id = ? AND parent_id = ?')
    .get(blockId, parentId) as PlacementRow | undefined
  if (row === undefined) throw AppError.notFound(`${blockId} under ${parentId}`)
  return row
}

function kindOf(ctx: Ctx, blockId: string): string | null {
  return ctx.db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(blockId) as string | null
}

/**
 * `+ Add field` / `+ Add template content` on a tag page: an empty row at the
 * end of the container, creating the container when the tag has none.
 */
export function addTagSlotRow(ctx: Ctx, tagBlockId: string, kind: TagContainerKind): AddedTagSlotRow {
  if (!isTagBlock(ctx, tagBlockId)) throw AppError.invalidInput('Not a tag.')
  const existing = getTagContainer(ctx, tagBlockId, kind)
  const containerId = existing ?? ensureTagContainer(ctx, tagBlockId, kind, nowMs())
  const containerPlacementId = placementOf(ctx, containerId, tagBlockId).id
  const row: BlockWithPlacement = createBlock(ctx, '', null, containerId, positionAfterLast(ctx.db, containerId))
  return { containerId, containerPlacementId, containerCreated: existing === null, row }
}

/** The tag a plain row sits directly under, with its placement; null otherwise. */
function tagParentOf(ctx: Ctx, blockId: string): { tagBlockId: string; placement: PlacementRow } | null {
  if (kindOf(ctx, blockId) !== null || isPropertyDefinition(ctx.db, blockId)) return null
  const placements = ctx.db
    .prepare(
      'SELECT id, parent_id, position FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ' +
        'AND block_id NOT IN (SELECT block_id FROM trash)',
    )
    .all(blockId) as PlacementRow[]
  for (const p of placements) {
    if (isTagBlock(ctx, p.parent_id)) return { tagBlockId: p.parent_id, placement: p }
  }
  return null
}

/**
 * Settle a row the user typed directly under a tag and has just left: it
 * goes into Template, whatever its name ("Fields" and "Template" included;
 * Miguel's answers of 2026-10-13). A tag has its Fields from the start, and
 * Template is made by the first row it takes. Returns null for a row that
 * is not a plain, named, direct child of a tag.
 */
export function settleTagChild(ctx: Ctx, blockId: string): SettledTagChild | null {
  const home = tagParentOf(ctx, blockId)
  if (home === null) return null
  const content = (ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(blockId) as string).trim()
  if (content === '') return null

  const { db } = ctx
  const now = nowMs()
  const existing = getTagContainer(ctx, home.tagBlockId, TEMPLATE_KIND)
  const containerId = existing ?? ensureTagContainer(ctx, home.tagBlockId, TEMPLATE_KIND, now)
  db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
    containerId,
    positionAfterLast(db, containerId),
    home.placement.id,
  )
  syncTagTemplate(ctx, tagName(ctx, home.tagBlockId)!, now)
  ctx.requestOrgSync()
  return {
    blockId,
    placementId: home.placement.id,
    fromParentId: home.placement.parent_id,
    fromPosition: home.placement.position,
    containerId,
    containerPlacementId: placementOf(ctx, containerId, home.tagBlockId).id,
    containerCreated: existing === null,
  }
}

/** Put back exactly what `settleTagChild` changed. */
export function unsettleTagChild(ctx: Ctx, receipt: SettledTagChild): void {
  const { db } = ctx
  const now = nowMs()
  cascadeTrashTemplateCopies(ctx, receipt.blockId, now)
  db.prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(
    receipt.fromParentId,
    receipt.fromPosition,
    receipt.placementId,
  )
  if (receipt.containerCreated) {
    db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(receipt.containerId, now)
  }
  ctx.requestOrgSync()
}

/**
 * Where a block created or placed directly under a tag actually goes (C2).
 *
 * A plain block goes into the tag's Template, created if missing; anything
 * with a kind (the containers themselves, a search node) stays on the tag.
 * Returns `parentId` unchanged for any parent that is not a tag.
 *
 * An EMPTY new row is left where it was asked for: it is a row the user is
 * about to type into, and its name decides what it becomes. It is settled
 * when the user leaves it (`settleTagChild`).
 */
export function routeUnderTag(
  ctx: Ctx,
  parentId: string | null,
  block: { id: string | null; kind: string | null; content: string },
): string | null {
  if (parentId === null || block.kind !== null || !isTagBlock(ctx, parentId)) return parentId
  if (block.id !== null && isPropertyDefinition(ctx.db, block.id)) {
    throw AppError.invalidInput('A field stays in its tag’s Fields.')
  }
  if (block.content.trim() === '') return parentId
  return getTagContainer(ctx, parentId, TEMPLATE_KIND) ?? ensureTagContainer(ctx, parentId, TEMPLATE_KIND, nowMs())
}
