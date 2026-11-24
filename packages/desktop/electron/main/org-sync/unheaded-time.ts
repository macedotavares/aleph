// When a block the files hold no heading for was made: a field's value typed
// in its holder's drawer, `[[id:…][label]]`, or a node a text links with no
// heading of its own (docs/engine.md, Times, ids and the drawer). Its line
// carries no `:CREATED:` or `:UPDATED:`, so every read of its file (a load, a
// reload, a take from another device) gives it this, the same each time:
//
//   - the moment its id holds, a UUIDv7's (`newBlockId`), to the minute, as a
//     heading's `:CREATED:` holds one;
//   - for an id that holds none (a UUIDv4 from before EA12c, an id typed in
//     Emacs), its earliest holder's creation, to the minute: a value is typed
//     into a block that stands already, so that is never later than the
//     value was made;
//   - null when neither says, for its caller's clock.
//
// An edit to a value's text moves its time in the session; the next read of
// its file takes it back to this (the user's answer of 2026-11-24: an exact
// edit time would write a time per value into the file).

import type { Database } from 'better-sqlite3'
import { createdOfId } from '@aleph/org'
import { statement } from '../db/statements.js'

export function unheadedTime(db: Database, id: string): number | null {
  const fromId = createdOfId(id)
  if (fromId !== null) return fromId
  const holders = statement(
    db,
    'SELECT MIN(b.created_at) FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
      'JOIN blocks b ON b.id = bp.block_id WHERE v.ref_block_id = ?',
    { pluck: true },
  ).get(id) as number | null | undefined
  return holders === null || holders === undefined ? null : Math.floor(holders / 60_000) * 60_000
}
