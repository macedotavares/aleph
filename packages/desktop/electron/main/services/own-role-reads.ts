// Which tag or field carries one of Aleph's roles (CLAUDE.md, rule 12,
// `own-roles.ts`): the reads, a leaf below every write, so a placement's
// upkeep can ask for a field by its role (docs/plans/split-blocks.md, seam 15).

import { OWN_TAGS, TAGS_BLOCK_ID, type OwnFieldRole, type OwnTagRole } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'

/** The live tag carrying `role`, the first under Tags when two do (an edit outside Aleph); null when none does. */
export function ownTagBlock(ctx: Ctx, role: OwnTagRole): { id: string; name: string } | null {
  const row = statement(
    ctx.db,
    'SELECT b.id AS id, b.content AS name FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? ' +
      "WHERE b.role = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position LIMIT 1",
  ).get(TAGS_BLOCK_ID, role) as { id: string; name: string } | undefined
  return row ?? null
}

/** The name of the tag carrying `role`; its first name while none does. */
export function ownTagName(ctx: Ctx, role: OwnTagRole): string {
  return ownTagBlock(ctx, role)?.name ?? OWN_TAGS[role]
}

/** The live field carrying `role`, the oldest when two do; null when none does. */
export function ownFieldId(ctx: Ctx, role: OwnFieldRole): string | null {
  return (
    (statement(
      ctx.db,
      'SELECT d.id FROM property_definitions d JOIN blocks b ON b.id = d.id ' +
        'WHERE b.role = ? AND d.id NOT IN (SELECT block_id FROM trash) ORDER BY b.created_at, d.id LIMIT 1',
      { pluck: true },
    ).get(role) as string | undefined) ?? null
  )
}
