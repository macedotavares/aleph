// Where a search node sits, read into its query: "this node" and "this
// node's parent" (FD2, docs/plans/fields.md), named by the blocks above it.

import type { SearchQuery, ThisNode } from '@aleph/shared'
import { THIS_NODE, resolveThisNodes } from '@aleph/shared'
import type { Ctx } from './context.js'

/**
 * The query with "this node" and "this node's parent" (FD2,
 * docs/plans/fields.md) named by the blocks the search node sits under: its
 * first place's parent, and that block's. A search node with no parent finds
 * nothing for such a clause.
 */
export function thisNodesOf(ctx: Ctx, blockId: string, query: SearchQuery, drawnUnder?: string): SearchQuery {
  if (query.filter === null) return query
  const parentOf = (id: string): string | null =>
    (ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ORDER BY rowid LIMIT 1').pluck().get(id) as
      | string
      | undefined) ?? null
  const here = drawnUnder ?? parentOf(blockId)
  const resolve = (which: ThisNode): string | null => (which === THIS_NODE ? here : here === null ? null : parentOf(here))
  // An id no block has: the clause matches nothing.
  return { ...query, filter: resolveThisNodes(query.filter, resolve, '00000000-0000-0000-0000-000000000000') }
}
