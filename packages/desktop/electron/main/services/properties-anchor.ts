// The Properties anchor's one invariant: every direct child is a property
// definition, and every definition lives there.
//
// The loader already holds the file to it — each direct child of the
// anchor becomes a definition on load (`org-sync/load.ts`,
// `loadPropertyDefinitions`). The runtime did not. A row created with `+`
// got a block and a placement and no `property_definitions` row, so it
// looked like a property (by position), opened into nothing, appeared in no
// picker, and was dropped on the next save because the serializer writes
// the anchor from definitions. These helpers are the runtime half of the
// same rule, called by every path that can put a block under the anchor or
// take one out.

import type { Database } from 'better-sqlite3'
import { PROPERTIES_BLOCK_ID } from '@aleph/org'
import { AppError } from './context.js'

function exists(db: Database, sql: string, ...params: unknown[]): boolean {
  return db.prepare(`SELECT EXISTS(${sql})`).pluck().get(...params) === 1
}

export function isPropertyDefinition(db: Database, blockId: string): boolean {
  return exists(db, 'SELECT 1 FROM property_definitions WHERE id = ?', blockId)
}

/**
 * Two definitions sharing a name make every by-name lookup ambiguous
 * (`findOrCreatePropertyDefinition`, drawer keys). `updateBlock` refuses a
 * rename onto a taken name; the paths that create a definition refuse the
 * same thing, BEFORE they write anything, since no transaction wraps them.
 */
export function assertDefinitionNameFree(db: Database, name: string, exceptId: string | null): void {
  const trimmed = name.trim()
  if (trimmed === '') return
  if (
    exists(
      db,
      'SELECT 1 FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id ' +
        'WHERE b.content = ? AND pd.id != ? AND pd.id NOT IN (SELECT block_id FROM trash)',
      trimmed,
      exceptId ?? '',
    )
  ) {
    throw AppError.invalidInput(`Property "${trimmed}" already exists.`)
  }
}

/**
 * Whether a node holding the definition's field holds `name` as another
 * field: a field of its own (no definition) or a live definition's. A field
 * in the Trash holds no name (backlog #1374), so its row is passed.
 */
export function isNameHeldOnHolders(db: Database, definitionId: string, name: string): boolean {
  return exists(
    db,
    'SELECT 1 FROM block_properties mine JOIN block_properties other ON other.block_id = mine.block_id ' +
      'WHERE mine.property_id = ? AND other.key = ? AND other.id != mine.id ' +
      'AND (other.property_id IS NULL OR other.property_id NOT IN (SELECT block_id FROM trash))',
    definitionId,
    name,
  )
}

/**
 * A node holds one live field of a name: a rename of a definition onto a
 * name one of its holders holds as another field is refused, by its
 * settings and by its row alike, before anything is written. A live
 * definition of the name is refused by `assertDefinitionNameFree`; this
 * catches a field of its own, which a load would join to the renamed one.
 */
export function assertNameFreeOnHolders(db: Database, definitionId: string, name: string): void {
  if (isNameHeldOnHolders(db, definitionId, name)) {
    throw AppError.invalidInput(`Can’t rename this property to “${name}”. A node that holds it has another property called “${name}”.`)
  }
}

/**
 * Make `blockId` a definition with the defaults the loader gives a heading
 * that has no drawer: text, multiple, freeform, suggesting saved values.
 * A no-op for a block that already is one. Callers check the name first.
 */
export function ensureDefinitionRow(db: Database, blockId: string, now: number): void {
  db.prepare(
    "INSERT OR IGNORE INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, 'free', 1, ?, ?)",
  ).run(blockId, now, now)
}

/**
 * Called before a block's existing placement moves under the anchor.
 *
 * The block becomes a definition, so it has to be something a definition
 * can be. The serializer writes a definition as a synthesised heading and
 * drawer — its tags and property values have nowhere to go, and a block
 * placed elsewhere as well would be written in full twice. Refusing is the
 * lossless answer; the user can strip those first.
 */
export function assertCanEnterProperties(db: Database, blockId: string, placementId: string): void {
  if (isPropertyDefinition(db, blockId)) {
    throw AppError.invalidInput('This property is already in Properties.')
  }
  if (exists(db, 'SELECT 1 FROM placements WHERE block_id = ? AND id != ?', blockId, placementId)) {
    throw AppError.invalidInput('A block that appears in more than one place cannot become a property.')
  }
  if (exists(db, 'SELECT 1 FROM block_tags WHERE block_id = ? AND implied = 0', blockId)) {
    throw AppError.invalidInput('A tagged block cannot become a property.')
  }
  if (
    exists(
      db,
      'SELECT 1 FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id ' +
        'WHERE bp.block_id = ?',
      blockId,
    )
  ) {
    throw AppError.invalidInput('A block with property values cannot become a property.')
  }
  const kind = db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(blockId) as
    | string
    | null
    | undefined
  if (kind !== null && kind !== undefined && kind !== '') {
    throw AppError.invalidInput('This block cannot become a property.')
  }
  const content = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(blockId) as string | undefined
  assertDefinitionNameFree(db, content ?? '', blockId)
}

/**
 * Called before a definition's placement moves out from under the anchor.
 *
 * Refused. A property lives in Properties; Tab or a drag that would nest it
 * under another property is almost always an accident, and demoting it
 * would silently drop its bindings, its values' link to it, or its
 * settings. Decided 2026-09-24: always refuse, even for an unused one.
 *
 * The exception is `undoingPromotion`: undo of a Shift+Tab that brought a
 * plain block in. Then the block goes back to being plain — provided it is
 * still unused and on its defaults, which it is whenever undo replays in
 * order, since anything done to it since is undone first.
 */
export function leaveProperties(db: Database, blockId: string, undoingPromotion: boolean): void {
  if (!isPropertyDefinition(db, blockId)) return
  if (!undoingPromotion) {
    throw AppError.invalidInput('A property keeps its place in Properties. Delete it to remove it.')
  }
  const inUse =
    exists(db, 'SELECT 1 FROM tag_properties WHERE property_id = ?', blockId) ||
    exists(db, 'SELECT 1 FROM block_properties WHERE property_id = ?', blockId)
  const configured = exists(
    db,
    "SELECT 1 FROM property_definitions WHERE id = ? AND (type != 'free' OR multi != 1 " +
      "OR values_mode != 'freeform' OR suggest_saved != 1)",
    blockId,
  )
  if (inUse || configured) {
    throw AppError.invalidInput('A property keeps its place in Properties. Delete it to remove it.')
  }
  db.prepare('DELETE FROM property_definitions WHERE id = ?').run(blockId)
}

/**
 * Called before a NEW placement is created under the anchor.
 *
 * The only placement that belongs there is a definition's own row, so the
 * one legitimate case is putting back the row of a definition that lost it —
 * the undo of removing it. A second row for a definition, or a reference to
 * a block that is not one, is refused.
 */
export function assertCanPlaceUnderProperties(db: Database, blockId: string): void {
  if (!isPropertyDefinition(db, blockId)) {
    throw AppError.invalidInput('Only a property can be placed in Properties.')
  }
  if (
    exists(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?', blockId, PROPERTIES_BLOCK_ID)
  ) {
    throw AppError.invalidInput('This property is already in Properties.')
  }
}
