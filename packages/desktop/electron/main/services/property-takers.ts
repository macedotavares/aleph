// Which nodes can take a property from a selection (backlog #2143,
// docs/plans/properties-on-a-selection.md, decision 7): the main process
// decides it, since rows the window left out have no element to ask. Read by
// the selection's facts and by the write itself (`selection-fields.ts`).

import { ANCHOR_BLOCK_IDS, CONTAINER_KINDS, DAYS_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'

/**
 * Of `blockIds`, those a property can go on, in the order asked and each once,
 * in one statement however many are asked. Left out: a node that is gone or in
 * the Trash, an anchor, an Options, Fields or Template container, a property's
 * definition, a tag, a year and a month. A day stays in.
 */
export function propertyTakers(ctx: Ctx, blockIds: readonly string[]): Set<string> {
  const takers = statement(
    ctx.db,
    `SELECT b.id FROM json_each(@ids) j CROSS JOIN blocks b ON b.id = j.value
      WHERE b.id NOT IN (SELECT block_id FROM trash)
        AND b.id NOT IN (SELECT value FROM json_each(@anchors))
        AND (b.kind IS NULL OR b.kind NOT IN (SELECT value FROM json_each(@containers)))
        AND b.id NOT IN (SELECT id FROM property_definitions)
        AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id IN (@tags, @days))
        AND NOT EXISTS (SELECT 1 FROM placements p JOIN placements up ON up.block_id = p.parent_id WHERE p.block_id = b.id AND up.parent_id = @days)
      ORDER BY j.key`,
    { pluck: true },
  ).all({
    ids: JSON.stringify(blockIds),
    anchors: JSON.stringify([...ANCHOR_BLOCK_IDS]),
    containers: JSON.stringify(CONTAINER_KINDS),
    tags: TAGS_BLOCK_ID,
    days: DAYS_BLOCK_ID,
  }) as string[]
  return new Set(takers)
}
