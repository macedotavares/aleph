// Anchor seeding — a faithful port of src-tauri/src/db/seed.rs.
//
// The eight anchors have hardcoded UUIDs and fixed positions in the tree. They
// are restored from trash unconditionally on every run: an anchor must never
// stay deleted.
//
// The ids live in `@aleph/shared` and reach here through `@aleph/org`. They
// used to be declared in this file as well, which meant adding the Schema
// anchor would have meant writing the same uuid into four files.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { ANCHOR_LABELS } from '@aleph/shared'
import {
  ANCHOR_IDS,
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/org'

export {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
}

/**
 * The heading text an anchor gets when it is CREATED.
 *
 * Only then. The org file wins afterwards — the Favorites anchor in the real
 * workspace carries empty content and a plain `** Favorites` block sits beside
 * it, and renaming the anchor to match would put two identical headings in the
 * user's file over something they never asked for.
 */
export { ANCHOR_LABELS }

/**
 * Every anchor below Root: its label, its one legal parent, and its position
 * there.
 *
 * Order matters — Schema is created before the two anchors parented to it.
 *
 * Tags and Properties sat under Root until the Schema anchor existed, so for
 * any workspace written before it they are found in the wrong place and moved
 * (see {@link ensureSeedPlacements}). That move is the whole migration.
 */
const CHILD_ANCHORS: ReadonlyArray<readonly [string, string, string]> = [
  // Home is Root's first child, the first thing in the file (O7). 'Zz' sorts
  // before 'a0', where a loaded file puts Root's first child.
  [HOME_BLOCK_ID, ROOT_BLOCK_ID, 'Zz'],
  [LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, 'a0'],
  [DAYS_BLOCK_ID, ROOT_BLOCK_ID, 'a1'],
  [SCHEMA_BLOCK_ID, ROOT_BLOCK_ID, 'a2'],
  [TAGS_BLOCK_ID, SCHEMA_BLOCK_ID, 'a0'],
  [PROPERTIES_BLOCK_ID, SCHEMA_BLOCK_ID, 'a1'],
  [FAVORITES_BLOCK_ID, ROOT_BLOCK_ID, 'a4'],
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
  for (const id of ANCHOR_IDS) insert.run(id, ANCHOR_LABELS[id] ?? '', now, now)

  ensureSeedPlacements(db)
}

/**
 * Guarantee every child anchor exists as a block and sits at its one legal
 * parent.
 *
 * Runs after the org load, which rebuilds `placements` from the file — so for
 * a file that still carries the old shape this is where Tags and Properties
 * are moved under Schema. The placement is UPDATED in place: `placements`
 * children reference the parent BLOCK, so the subtree rides along untouched. A
 * delete-and-insert would have taken it with them.
 */
function ensureSeedPlacements(db: Database): void {
  const now = Date.now()

  // Root must exist first — it is the foreign-key target for the rest.
  db.prepare(
    "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, 'Root', NULL, ?, ?)",
  ).run(ROOT_BLOCK_ID, now, now)

  const insertBlock = db.prepare(
    'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  const findPlacement = db.prepare(
    'SELECT id FROM placements WHERE block_id = ? AND parent_id = ?',
  )
  const insertPlacement = db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  // One anchor, one placement. A second one would render the anchor twice and
  // make the serializer emit its whole subtree as a clone link.
  const dropElsewhere = db.prepare(
    'DELETE FROM placements WHERE block_id = ? AND (parent_id IS NULL OR parent_id != ?)',
  )
  const movePlacement = db.prepare(
    'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?',
  )
  const findAnywhere = db.prepare(
    'SELECT id FROM placements WHERE block_id = ? ORDER BY created_at ASC LIMIT 1',
  )

  for (const [blockId, parentId, position] of CHILD_ANCHORS) {
    insertBlock.run(blockId, ANCHOR_LABELS[blockId] ?? '', now, now)

    const here = findPlacement.get(blockId, parentId) as { id: string } | undefined
    if (here === undefined) {
      const misplaced = findAnywhere.get(blockId) as { id: string } | undefined
      if (misplaced !== undefined) movePlacement.run(parentId, position, misplaced.id)
      else insertPlacement.run(randomUUID(), blockId, parentId, position, now)
    }
    dropElsewhere.run(blockId, parentId)
  }
}
