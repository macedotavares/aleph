// V28: two lookups the load made once per block, by index
// (docs/plans/t7-tag-inheritance.md, Scale).
//
// - A parent's first and last key (`positionBeforeFirst`,
//   `positionAfterLast`) read the parent's rows through
//   `idx_placements_parent_id` and compared every key, so filing N nodes in
//   the Library cost N². With the key in the index, MIN and MAX are one seek,
//   and a parent's children come back already sorted.
// - "Has this block a row for this field?" went through
//   `idx_block_properties_property_id` and read the field's row on every
//   block that has one: the load's seeding pass (step 8) was N² in tagged
//   blocks. The pair is one seek.

import type { Database } from 'better-sqlite3'

export function v28(db: Database): void {
  db.exec('CREATE INDEX IF NOT EXISTS idx_placements_parent_position ON placements(parent_id, position);')
  db.exec('CREATE INDEX IF NOT EXISTS idx_block_properties_block_property ON block_properties(block_id, property_id);')
}
