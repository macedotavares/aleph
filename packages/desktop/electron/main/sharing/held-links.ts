// The links to a shared node in this person's own rows, once the node is here
// (docs/plans/network.md, rule 16). Until then such a link is an address that
// lets whoever holds it in. From then on it is a link to the node, as any
// other: it reads as the node's name, follows a rename, and the address is
// gone from the file. A row inside a shared node keeps the link it was given,
// since the people there may not have this node, and a link to it would tell
// them its name.

import { CODE_KIND, withNodeLinks, type PublicKeyHex } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { sharedNodeOf } from '../db/shared-rows.js'
import { updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'

/** Makes each link that opens the node of `room` a link to the node `id`, which reads as `title`. How many rows changed. */
export function linkHeldNode(ctx: Ctx, room: PublicKeyHex, id: string, title: string): number {
  const { db } = ctx
  const rows = statement(db, 'SELECT id, content, origin, updated_at FROM blocks WHERE instr(content, ?) > 0 AND kind IS NOT ?').all(room, CODE_KIND) as Array<{
    id: string
    content: string
    origin: string | null
    updated_at: number
  }>
  let changed = 0
  for (const row of rows) {
    if (sharedNodeOf(db, row.id) !== null) continue
    const content = withNodeLinks(row.content, room, id, title)
    if (content === row.content) continue
    // Nobody edited the row: its time and its origin stay.
    updateBlock(ctx, row.id, content, null, { at: row.updated_at, origin: row.origin })
    changed += 1
  }
  return changed
}
