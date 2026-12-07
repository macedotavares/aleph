// A tag holds its `Fields` and `Template` containers, and nothing else.
//
// A tag has its Fields from the start (Miguel's answer of 2026-10-13), and a
// plain row placed on a tag goes into its Template, made by the first row it
// takes (docs/plans/tag-property-creation.md, C2). No row is typed on a tag
// (docs/plans/tag-page-config-only.md): Enter on it rings, Fields and
// Template each end in their + row, and Template is drawn while there is
// none. No row becomes a container by its name or by a menu: that was C3
// (docs/plans/no-legacy-paths.md).
import type {
  AddedTagSlotRow,
  BlockWithPlacement,
  TagContainerKind,
} from '@aleph/shared'
import { TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import { createBlock } from './blocks.js'
import { ensureTagContainer, getTagContainer } from './tag-blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { positionAfterLast } from './positions.js'
import { isPropertyDefinition } from './properties-anchor.js'

interface PlacementRow {
  id: string
  parent_id: string
  position: string
}

function tagName(ctx: Ctx, tagBlockId: string): string | null {
  const row = statement(
    ctx.db,
    'SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id ' +
      'WHERE b.id = ? AND p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash)',
    { pluck: true },
  ).get(tagBlockId, TAGS_BLOCK_ID) as string | undefined
  return row === undefined || row === '' ? null : row
}

/**
 * Whether `blockId` is one of a live tag's containers of `kinds`, placed on
 * it, or on the tag `on` when given. The file writes a tag's fields and
 * template as its containers' rows, and a load reads them only on a tag
 * (EA13d): a container off its tag, or its Fields in the trash while the tag
 * isn't, loses them at the next load. Every container of a kind counts, not
 * only the first (`getTagContainer`): a tag can hold two Templates, one
 * restored beside one made meanwhile, or one from each of two computers.
 */
export function isTagContainerOnTag(ctx: Ctx, blockId: string, kinds: readonly string[], on?: string): boolean {
  const onTag = on === undefined ? [] : [on]
  return (
    statement(
      ctx.db,
      'SELECT 1 FROM blocks c JOIN placements p ON p.block_id = c.id JOIN placements t ON t.block_id = p.parent_id ' +
        `WHERE c.id = ? AND c.kind IN (${kinds.map(() => '?').join(', ')}) AND t.parent_id = ? ` +
        'AND p.parent_id NOT IN (SELECT block_id FROM trash)' +
        (on === undefined ? '' : ' AND p.parent_id = ?'),
    ).get(blockId, ...kinds, TAGS_BLOCK_ID, ...onTag) !== undefined
  )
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

/**
 * Where a block created or placed directly under a tag actually goes (C2).
 *
 * A plain block goes into the tag's Template, created if missing, empty or
 * named: no row is typed on a tag (docs/plans/tag-page-config-only.md).
 * Anything with a kind (the containers themselves, a search node) stays on
 * the tag. Returns `parentId` unchanged for any parent that is not a tag.
 */
export function routeUnderTag(
  ctx: Ctx,
  parentId: string | null,
  block: { id: string | null; kind: string | null },
): string | null {
  if (parentId === null || block.kind !== null || !isTagBlock(ctx, parentId)) return parentId
  if (block.id !== null && isPropertyDefinition(ctx.db, block.id)) {
    throw AppError.invalidInput('A field stays in its tag’s Fields.')
  }
  return getTagContainer(ctx, parentId, TEMPLATE_KIND) ?? ensureTagContainer(ctx, parentId, TEMPLATE_KIND, nowMs())
}
