// Anchor seeding — a faithful port of src-tauri/src/db/seed.rs.
//
// The six anchors have hardcoded UUIDs and fixed positions under Root. They
// are restored from trash unconditionally on every run: an anchor must never
// stay deleted.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'

export const ROOT_BLOCK_ID = '00000000-0000-0000-0000-000000000001'
export const LIBRARY_BLOCK_ID = '00000000-0000-0000-0000-000000000002'
export const DAYS_BLOCK_ID = '00000000-0000-0000-0000-000000000003'
export const TAGS_BLOCK_ID = '00000000-0000-0000-0000-000000000004'
export const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005'
export const FAVORITES_BLOCK_ID = '00000000-0000-0000-0000-000000000006'

const ANCHOR_IDS = [
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  FAVORITES_BLOCK_ID,
] as const

const ANCHOR_LABELS = ['Root', 'Library', 'Calendar', 'Tags', 'Properties', 'Favorites'] as const

/** Library, Calendar, Tags, Properties and Favorites, with their positions under Root. */
const CHILD_ANCHORS: ReadonlyArray<readonly [string, string, string]> = [
  [LIBRARY_BLOCK_ID, 'Library', 'a0'],
  [DAYS_BLOCK_ID, 'Calendar', 'a1'],
  [TAGS_BLOCK_ID, 'Tags', 'a2'],
  [PROPERTIES_BLOCK_ID, 'Properties', 'a3'],
  [FAVORITES_BLOCK_ID, 'Favorites', 'a4'],
]

export function seedIfNeeded(db: Database): void {
  // Anchors must never stay deleted.
  db.prepare(
    `DELETE FROM trash WHERE block_id IN (${ANCHOR_IDS.map(() => '?').join(', ')})`,
  ).run(...ANCHOR_IDS)

  const existing = db.prepare('SELECT COUNT(*) AS n FROM blocks WHERE id = ?').get(ROOT_BLOCK_ID) as {
    n: number
  }

  if (existing.n > 0) {
    ensureSeedPlacements(db)
    return
  }

  const now = Date.now()
  const insert = db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  ANCHOR_IDS.forEach((id, i) => insert.run(id, ANCHOR_LABELS[i], now, now))

  ensureSeedPlacements(db)
}

/** Guarantee the five child anchors exist as blocks and sit under Root. */
function ensureSeedPlacements(db: Database): void {
  const now = Date.now()

  // Root must exist first — it is the foreign-key target for the rest.
  db.prepare(
    "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, 'Root', NULL, ?, ?)",
  ).run(ROOT_BLOCK_ID, now, now)

  const insertBlock = db.prepare(
    'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  const countPlacement = db.prepare(
    'SELECT COUNT(*) AS n FROM placements WHERE block_id = ? AND parent_id = ?',
  )
  const insertPlacement = db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )

  for (const [blockId, label, position] of CHILD_ANCHORS) {
    insertBlock.run(blockId, label, now, now)
    const { n } = countPlacement.get(blockId, ROOT_BLOCK_ID) as { n: number }
    if (n === 0) insertPlacement.run(randomUUID(), blockId, ROOT_BLOCK_ID, position, now)
  }
}
