// Trash service: soft-delete, restore, listing, and the tag-template cascade.
//
// Trashing is a row in `trash`, never a DELETE — restore has to be able to put
// the block back exactly where it was, and the org writer decides what to emit
// by joining against this table.

import type { Block } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/org'
import { fieldsParentsOfBlock, reconcileTagFields } from './blocks.js'
import { AppError, nowMs, toBlock, type BlockRow, type Ctx } from './context.js'
import { reconcileSubtree } from './library-filing.js'
import { ensureTagColors } from './tag-colors.js'

export function trashBlock(ctx: Ctx, blockId: string): void {
  const now = nowMs()
  // Captured before the trash row lands, so the containers are still
  // reachable; reconciled after, so they see the block as gone.
  const fieldsParents = fieldsParentsOfBlock(ctx, blockId)

  ctx.db
    .prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
    .run(blockId, now)

  cascadeTrashTemplateCopies(ctx, blockId, now)
  // Trashing a definition unbinds it from every tag that bound it — the
  // binding is a placement, and the placement's block is gone.
  for (const fields of fieldsParents) reconcileTagFields(ctx, fields)
  // Everything below is gone from the outline with it: a clone with another
  // place may leave the Library, whatever a row below stood in for too.
  reconcileSubtree(ctx, blockId)

  ctx.requestOrgSync()
}

/**
 * When a block is removed from a tag's template (the canonical source
 * under the Tags anchor), the copies that were deep-copied onto tagged
 * nodes should disappear too — *unless* the user has evolved a copy
 * after templating. A copy is considered "evolved" if any of:
 *   - It has a child whose `template_source_id` is NULL (user-added).
 *   - It has more than one placement (cloned/referenced from elsewhere).
 *   - It is referenced by a property value (`block_property_values.ref_block_id`).
 * The recursion ensures that when the user removes a deep template
 * subtree, copies of every node in that subtree get evaluated, not
 * just the directly-deleted root.
 */
export function cascadeTrashTemplateCopies(ctx: Ctx, sourceId: string, now: number): void {
  const { db } = ctx

  // Walk the source subtree (the deleted block plus all its descendants
  // in the template). For each source node, look up copies in the data
  // and cascade-trash the safe ones.
  const frontier: string[] = [sourceId]
  // A block placed inside its own subtree (a clone, or a placement line an
  // edit outside Aleph wrote there) makes the subtree a cycle. Without this,
  // the walk went round it for ever and its frontier grew until the process
  // ran out of memory.
  const seen = new Set<string>()
  for (;;) {
    const src = frontier.pop()
    if (src === undefined) break
    if (seen.has(src)) continue
    seen.add(src)

    // Collect source children so we can recurse into them next.
    const srcChildren = db
      .prepare('SELECT block_id FROM placements WHERE parent_id = ?')
      .pluck()
      .all(src) as string[]
    frontier.push(...srcChildren)

    // Copies of `src` that aren't already trashed.
    const copies = db
      .prepare(
        'SELECT id FROM blocks ' +
          'WHERE template_source_id = ? ' +
          'AND id NOT IN (SELECT block_id FROM trash)',
      )
      .pluck()
      .all(src) as string[]

    for (const copy of copies) {
      // Multi-placement: the copy is referenced from another spot
      // (clone or @-mention reify target). Don't cascade.
      const placementCount =
        (db
          .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?')
          .pluck()
          .get(copy) as number | undefined) ?? 0
      if (placementCount > 1) {
        continue
      }
      // Property-value ref: the copy is the value of some property.
      const propRefs =
        (db
          .prepare('SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?')
          .pluck()
          .get(copy) as number | undefined) ?? 0
      if (propRefs > 0) {
        continue
      }
      // User-added child: a non-trashed direct child without a
      // `template_source_id` is something the user added after
      // templating — preserve the copy so their work isn't lost.
      const userChildren =
        (db
          .prepare(
            'SELECT COUNT(*) FROM placements p ' +
              'JOIN blocks b ON b.id = p.block_id ' +
              'WHERE p.parent_id = ? ' +
              'AND b.template_source_id IS NULL ' +
              'AND b.id NOT IN (SELECT block_id FROM trash)',
          )
          .pluck()
          .get(copy) as number | undefined) ?? 0
      if (userChildren > 0) {
        continue
      }
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(copy, now)
    }
  }
}

export function restoreBlock(ctx: Ctx, blockId: string): void {
  const info = ctx.db.prepare('DELETE FROM trash WHERE block_id = ?').run(blockId)

  if (info.changes === 0) {
    throw AppError.notFound(blockId)
  }
  // The inverse of `trashBlock`'s unbinding: a restored definition is bound
  // again by every `Fields` container that still holds it.
  for (const fields of fieldsParentsOfBlock(ctx, blockId)) reconcileTagFields(ctx, fields)
  // And the subtree is back in the outline, with the places it brings.
  reconcileSubtree(ctx, blockId)
  // A restored tag is live again. Its colour row survived the trash; one
  // whose row is gone takes a colour here (docs/plans/tag-colours.md).
  const isTag =
    (ctx.db
      .prepare('SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)')
      .pluck()
      .get(blockId, TAGS_BLOCK_ID) as number | undefined) ?? 0
  if (isTag !== 0) ensureTagColors(ctx.db)

  ctx.requestOrgSync()
}

export function isBlockTrashed(ctx: Ctx, blockId: string): boolean {
  const trashed =
    (ctx.db
      .prepare('SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)')
      .pluck()
      .get(blockId) as number | undefined) ?? 0
  return trashed !== 0
}

export function listTrash(ctx: Ctx): Block[] {
  // Most-recently-trashed first: the trash view is a recovery surface, so the
  // block the user just lost has to be at the top.
  const rows = ctx.db
    .prepare(
      `SELECT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind
         FROM blocks b
         JOIN trash t ON t.block_id = b.id
         ORDER BY t.trashed_at DESC`,
    )
    .all() as BlockRow[]

  // `template_tag` is deliberately not selected — the trash list reports it as
  // absent regardless of what the row holds.
  return rows.map(row => toBlock({ ...row, template_tag: null }))
}
