// A mention into a field value (FD1, docs/plans/fields.md): a pill in a
// row's text names a node, and the row's fields that accept that node are
// offered on the pill's menu. Aleph guesses nothing: the menu only lists.

import { OPTIONS_KIND, effectiveValuesMode, picksNodes } from '@aleph/shared'
import type { Ctx } from './context.js'
import { getBlockProperties } from './block-properties.js'
import { executeSearchQuery } from './search.js'
import { getSearchQuery } from './search-queries.js'
import { statement } from '../db/statements.js'

/** The block's options, as a fixed field resolves them: the container's leaves, or a group's children. */
function optionIds(ctx: Ctx, defId: string): Set<string> {
  const db = ctx.db
  const container = statement(
    db,
    'SELECT c.id FROM placements cp JOIN blocks c ON c.id = cp.block_id ' +
      'WHERE cp.parent_id = ? AND c.kind = ? AND c.id NOT IN (SELECT block_id FROM trash) ORDER BY cp.position LIMIT 1',
    { pluck: true },
  ).get(defId, OPTIONS_KIND) as string | undefined
  const out = new Set<string>()
  if (container === undefined) return out
  const children = (id: string) =>
    statement(
      db,
      'SELECT p.block_id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
      { pluck: true },
    ).all(id) as string[]
  for (const child of children(container)) {
    const under = children(child)
    if (under.length === 0) out.add(child)
    else for (const leaf of under) out.add(leaf)
  }
  return out
}

/** The search-node children a field whose values are nodes takes them from. */
function sources(ctx: Ctx, defId: string): string[] {
  return statement(
    ctx.db,
    "SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.kind = 'search' " +
      'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
    { pluck: true },
  ).all(defId) as string[]
}

/**
 * The definitions of `holderId`'s fields that accept `nodeId` as a value
 * and don't hold it yet: a field whose values are nodes with no source, or
 * whose source finds the node; a field with fixed options, one of them the node.
 */
export async function fieldsTakingNode(ctx: Ctx, holderId: string, nodeId: string): Promise<string[]> {
  const out: string[] = []
  for (const field of getBlockProperties(ctx, holderId)) {
    const defId = field.propertyId
    if (defId === null || field.hidden === true) continue
    if (field.values.some((v) => v.refBlockId === nodeId)) continue
    if (picksNodes(field.propertyType, field.propertyValuesMode)) {
      const ids = sources(ctx, defId)
      if (ids.length === 0) {
        out.push(defId)
        continue
      }
      for (const id of ids) {
        const query = getSearchQuery(ctx, id)
        if (query === null) continue
        const found = await executeSearchQuery(ctx, id, query)
        if (found.some((r) => r.block.id === nodeId)) {
          out.push(defId)
          break
        }
      }
    } else if (effectiveValuesMode(field.propertyType, field.propertyValuesMode) === 'fixed' && optionIds(ctx, defId).has(nodeId)) {
      out.push(defId)
    }
  }
  return out
}
