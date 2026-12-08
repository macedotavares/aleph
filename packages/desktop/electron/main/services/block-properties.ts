// A node's values: its properties read, a value added, rebound, removed and
// reordered, a field shown and hidden on the node, and the values a field
// suggests (docs/plans/split-blocks.md, seam 11).
//
// Port of src-tauri/src/commands/blocks.rs. The SQL is carried over verbatim;
// only the parameter-binding idiom changes (rusqlite `?1`/`params![]` becomes
// better-sqlite3 `?` with positional arguments). Ordering clauses are
// load-bearing — sibling order and the canonical-placement choice both depend
// on them — so none of them were touched.

import { randomUUID } from 'node:crypto'
import { statement } from '../db/statements.js'
import { pluckGet, rawAll } from './sql-rows.js'
import { readDeclaration, liveVariable } from './property-definitions.js'
import {
  repeaterOf,
  parseOrgDate,
  formatRepeater,
  typedWords,
  type BlockProperty,
  type PropertyValue,
  type PropertySource,
  type PrimitiveType,
  type FieldAddress,
  type ReboundValue,
  type HiddenBlockField,
  type Block,
  type ContentKind,
  type ValuesMode,
} from '@aleph/shared'
import { matchQuery, PICKER_SCOPE } from './search-match.js'
import { nowMs, AppError, type Ctx } from './context.js'
import { resolveCanonicalTarget } from './canonical.js'
import { stripOrgLinks } from './org-links.js'
import { reconcileLibraryFiling, reconcileLibraryFilingOf, valueTargets } from './library-filing.js'
import { requiredFieldIds } from './tag-lineage.js'
import { boundFieldTags, fieldRowId, ensureFieldRow, isBoundOn } from './tag-fields.js'
import { syncBoxFromFieldRow } from './tag-tasks.js'
import { sourceOf } from './node-sources.js'
import { fieldCount } from './node-places.js'
import { placeholders, quoteIdent } from '../db/sql.js'

/**
 * A block's fields (docs/plans/p3-tag-changes-without-a-row-per-block.md).
 *
 * For each tag of the block, in the order the block got them, the tag's
 * effective fields, each once (`boundFieldTags`), each joined to its stored
 * row when it has one. An empty field has none: it reads under the id its
 * first value creates the row with (`fieldRowId`). The fields the block
 * hides are left out of that run and come last, marked `hidden`, with no
 * values, for the section's tray. Then the stored rows no tag of the block
 * binds, in the order they were made: a hand-added key reads `adhoc`, and a
 * row that came through a tag that has since stopped binding it reads
 * `trashed` ("No tag gives this field any more") until the next open.
 *
 * A definition in the trash is left out, so its field leaves every block
 * when it is trashed and comes back, values and all, with it.
 */
export function getBlockProperties(ctx: Ctx, blockId: string): BlockProperty[] {
  const { db } = ctx
  const fieldTags = boundFieldTags(db, blockId)
  const bound = [...fieldTags.keys()]
  const stored = statement(
    db,
    `SELECT bp.id, bp.block_id, bp.key, bp.source, bp.property_id,
            bp.created_at, bp.updated_at,
            COALESCE(pd.type, 'free'), COALESCE(pd.multi, 1),
            COALESCE(pd.values_mode, 'freeform'), COALESCE(pd.suggest_saved, 1)
       FROM block_properties bp
       LEFT JOIN property_definitions pd ON pd.id = bp.property_id
      WHERE bp.block_id = ?
        AND (bp.property_id IS NULL
             OR bp.property_id NOT IN (SELECT block_id FROM trash))
      ORDER BY bp.created_at ASC, bp.rowid ASC`,
    { raw: true },
  ).all(blockId) as unknown[][]
  if (bound.length === 0 && stored.length === 0) return []

  const storedByDef = new Map<string, unknown[]>()
  for (const row of stored) if (row[4] !== null) storedByDef.set(row[4] as string, row)
  // The definitions of the bound fields with no row yet, for their name and
  // declaration. The id list goes in as JSON, so the statement is one text.
  const missing = bound.filter((pid) => !storedByDef.has(pid))
  const defs = new Map<string, unknown[]>()
  if (missing.length > 0) {
    for (const row of statement(
      db,
      `SELECT pd.id, b.content, pd.type, pd.multi, pd.values_mode, pd.suggest_saved, b.created_at, b.updated_at
         FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id
        WHERE pd.id IN (SELECT value FROM json_each(?))
          AND pd.id NOT IN (SELECT block_id FROM trash)`,
      { raw: true },
    ).all(JSON.stringify(missing)) as unknown[][]) {
      defs.set(row[0] as string, row)
    }
  }
  const hidden =
    missing.length > 0
      ? new Set(statement(db, 'SELECT property_id FROM block_hidden_fields WHERE block_id = ?', { pluck: true }).all(blockId) as string[])
      : new Set<string>()
  // Required when some tag of the block marks it so, by the nearest binding
  // up the tag's lineage (T7).
  const required = bound.length > 0 ? requiredFieldIds(db, blockId) : new Set<string>()

  // Every stored row's values, in one query.
  const valuesMap = new Map<string, PropertyValue[]>()
  if (stored.length > 0) {
    for (const row of statement(
      db,
      `SELECT bpv.property_id, bpv.id, bpv.value, bpv.ref_block_id,
              bpv.position, bpv.created_at, bpv.updated_at,
              CASE WHEN vb.content LIKE '<%' THEN vb.content END
         FROM block_property_values bpv
         LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id
        WHERE bpv.property_id IN (SELECT id FROM block_properties WHERE block_id = ?)
        ORDER BY bpv.property_id, bpv.position ASC`,
      { raw: true },
    ).all(blockId) as unknown[][]) {
      const propId = row[0] as string
      const pv: PropertyValue = {
        id: row[1] as string,
        propertyId: propId,
        // As stored: empty while it follows its node (EA15b part 2). The
        // window draws a value naming a node as the node's own row.
        value: row[2] as string,
        refBlockId: row[3] as string | null,
        position: row[4] as number,
        createdAt: row[5] as number,
        updatedAt: row[6] as number,
      }
      // A Date value's repeater, read off its stamp (DT4).
      const stamp = row[7] as string | null
      const repeat = stamp === null ? null : repeaterOf(parseOrgDate(stamp)?.cookies ?? '')
      if (repeat !== null) pv.repeat = formatRepeater(repeat)
      const list = valuesMap.get(propId)
      if (list === undefined) valuesMap.set(propId, [pv])
      else list.push(pv)
    }
  }

  const fromRow = (row: unknown[], source: PropertySource): BlockProperty => {
    const id = row[0] as string
    const propertyId = row[4] as string | null
    const type = row[7] as PrimitiveType
    // An ad-hoc property has no definition, so COALESCE supplies the
    // defaults: accept anything, offer what has been used before.
    const declaration = readDeclaration(row, 9)
    return {
      id,
      blockId: row[1] as string,
      propertyId,
      key: row[2] as string,
      propertyType: type,
      propertyMulti: (row[8] as number) !== 0,
      propertyValuesMode: declaration.valuesMode,
      propertySuggestSaved: declaration.suggestSaved,
      ...valueRowSource(ctx, propertyId, type, declaration.valuesMode),
      isRequired: propertyId !== null && required.has(propertyId),
      source,
      fromTag: propertyId === null ? null : (fieldTags.get(propertyId) ?? null),
      values: valuesMap.get(id) ?? [],
      createdAt: row[5] as number,
      updatedAt: row[6] as number,
    }
  }
  const fromDef = (def: unknown[]): BlockProperty => {
    const propertyId = def[0] as string
    const type = def[2] as PrimitiveType
    const declaration = readDeclaration(def, 4)
    return {
      id: fieldRowId(blockId, propertyId),
      blockId,
      propertyId,
      key: def[1] as string,
      propertyType: type,
      propertyMulti: (def[3] as number) !== 0,
      propertyValuesMode: declaration.valuesMode,
      propertySuggestSaved: declaration.suggestSaved,
      ...valueRowSource(ctx, propertyId, type, declaration.valuesMode),
      isRequired: required.has(propertyId),
      source: 'tag',
      fromTag: fieldTags.get(propertyId) ?? null,
      values: [],
      createdAt: def[6] as number,
      updatedAt: def[7] as number,
    }
  }

  const shown: BlockProperty[] = []
  const hiddenFields: BlockProperty[] = []
  const used = new Set<string>()
  for (const pid of bound) {
    const row = storedByDef.get(pid)
    if (row !== undefined) {
      used.add(row[0] as string)
      shown.push(fromRow(row, 'tag'))
      continue
    }
    const def = defs.get(pid)
    if (def === undefined) continue
    if (hidden.has(pid)) hiddenFields.push({ ...fromDef(def), hidden: true })
    else shown.push(fromDef(def))
  }
  for (const row of stored) {
    if (used.has(row[0] as string)) continue
    shown.push(fromRow(row, row[3] === 'adhoc' ? 'adhoc' : 'trashed'))
  }
  return [...shown, ...hiddenFields]
}

/**
 * Add a value to a field. An empty tag field has no row yet, so the call
 * names the field by its address, and the first value creates the row
 * under the address's id (./tag-fields.ts).
 */
export function addPropertyValue(
  ctx: Ctx,
  field: FieldAddress,
  value: string,
  refBlockId: string | null,
  /** The value's id, where the caller makes it: a move's fill (./field-from-parent.ts). */
  id?: string,
): PropertyValue {
  const { db } = ctx
  const now = nowMs()
  const propertyId = ensureFieldRow(db, field, now)
  const maxPos = pluckGet<number>(db, 'SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?', propertyId) ?? -1
  const position = maxPos + 1
  const valId = id ?? randomUUID()
  // Defensive: callers pass plain text in `value`, but if pill source
  // ever leaks in we'd round-trip into the same nested-link corruption
  // that updateBlock guards against. Strip pills here too.
  const stripped = stripOrgLinks(value)
  db.prepare(
    'INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) ' + 'VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(valId, propertyId, stripped, refBlockId, position, now, now)
  db.prepare('UPDATE block_properties SET value = ?, updated_at = ? WHERE id = ?').run(stripped, now, propertyId)
  // A field a tag maps the checkbox onto ticks or unticks it (T9).
  syncBoxFromFieldRow(db, propertyId, now)
  // A field that holds a node with a row elsewhere is one of its places, and
  // files it in the Library as a second row would; a value typed here for
  // the first time files nothing (your answer of 2026-11-19,
  // docs/plans/exact-clones.md).
  if (refBlockId !== null) reconcileLibraryFiling(ctx, refBlockId)
  ctx.requestOrgSync()
  return {
    id: valId,
    propertyId,
    value: stripped,
    refBlockId,
    position,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Repoint a property value to an existing block — the value-field analog of
 * "convert to clone" for outline rows. Used when a value's content reduces
 * to a single `[[id:UUID][label]]` link: instead of leaving the value as an
 * orphan block whose content happens to be a pill, we swap the value's
 * `ref_block_id` to the linked block (filing it in the Library when it is
 * already placed or referenced elsewhere; see the gate below), trash the
 * abandoned orphan, and let the row re-render against the canonical target.
 *
 * `fromTrash` is a rebind's undo or redo: the target is the node the other
 * direction put in the Trash, brought back first. Without it the undo of a
 * pick asked for a node in the Trash, was refused, and did nothing.
 */
export function rebindPropertyValueRef(ctx: Ctx, valueId: string, newRefBlockId: string, label: string, fromTrash = false): ReboundValue {
  const { db } = ctx
  const now = nowMs()

  const oldRef = pluckGet<string | null>(db, 'SELECT ref_block_id FROM block_property_values WHERE id = ?', valueId) ?? null

  // The node was trashed below, with no place and no rows under it, so
  // nothing went with it.
  if (fromTrash) db.prepare('DELETE FROM trash WHERE block_id = ? AND root_id IS NULL').run(newRefBlockId)

  const targetExists = (pluckGet<number>(db, 'SELECT COUNT(*) FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)', newRefBlockId) ?? 0) > 0
  if (!targetExists) {
    throw AppError.notFound(newRefBlockId)
  }

  // A value field points at an identity. The suggestion list it is picked
  // from is mention search, which also surfaces wrappers — resolve past them
  // so the value doesn't bind to a rendering. See ./canonical.ts.
  const refBlockId = resolveCanonicalTarget(db, newRefBlockId)

  // A block private to its value stays unplaced, the way every value block
  // starts. A node with a row elsewhere is filed by the field that holds it,
  // as a second row would file it, and the one it leaves may go (your answer
  // of 2026-11-19, docs/plans/exact-clones.md): refiled below.

  db.prepare('UPDATE block_property_values SET ref_block_id = ?, value = ?, updated_at = ? WHERE id = ?').run(refBlockId, label, now, valueId)
  // Picking a mapped field's Done ticks the box; another value unticks it (T9).
  const fieldRow = pluckGet<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', valueId)
  if (fieldRow !== undefined && fieldRow !== null) syncBoxFromFieldRow(db, fieldRow, now)

  let trashed: string | null = null
  if (oldRef !== null && oldRef !== refBlockId) {
    // Trash the abandoned ref only if it was a private orphan with no
    // placements, no children, no remaining property-value users —
    // otherwise it's still legitimately reachable somewhere.
    const placements = pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', oldRef) ?? 0
    const children = pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE parent_id = ?', oldRef) ?? 0
    const otherRefs = fieldCount(db, oldRef)
    if (placements === 0 && children === 0 && otherRefs === 0) {
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(oldRef, now)
      trashed = oldRef
    }
  }
  reconcileLibraryFiling(ctx, ...[refBlockId, oldRef].filter((id): id is string => id !== null && id !== trashed))

  ctx.requestOrgSync()
  return { trashed }
}

/**
 * Show a tag field × took off this block: its hidden mark goes, and the
 * field reads again, empty. The section's tray offers it.
 */
export function showBlockField(ctx: Ctx, blockId: string, propertyId: string): void {
  ctx.db.prepare('DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').run(blockId, propertyId)
  ctx.requestOrgSync()
}

/**
 * × on a field of this block. Its values and its row go. A field a tag of
 * the block binds is then hidden on this block (`block_hidden_fields`, the
 * block's `:HIDDEN:` line), whichever tag binds it, until "+ field" in the
 * tray shows it again; the tag's other blocks keep it. The mark stays while
 * no tag binds the field, so a tag taken off and put back keeps it hidden.
 * A field no tag binds just goes.
 */
export function hideBlockField(ctx: Ctx, blockId: string, propertyId: string): HiddenBlockField {
  const { db } = ctx
  const now = nowMs()
  const receipt: HiddenBlockField = { blockId, propertyId, row: null, values: [], hidden: false }
  db.transaction(() => {
    const row = db.prepare('SELECT * FROM block_properties WHERE block_id = ? AND property_id = ?').get(blockId, propertyId) as
      | Record<string, unknown>
      | undefined
    if (row !== undefined) {
      receipt.row = row
      receipt.values = db.prepare('SELECT * FROM block_property_values WHERE property_id = ? ORDER BY position').all(row['id']) as Array<
        Record<string, unknown>
      >
      db.prepare('DELETE FROM block_property_values WHERE property_id = ?').run(row['id'])
      db.prepare('DELETE FROM block_properties WHERE id = ?').run(row['id'])
      // The nodes its values named have one place fewer.
      reconcileLibraryFilingOf(
        ctx,
        receipt.values.flatMap((v) => (v['ref_block_id'] === null ? [] : [v['ref_block_id'] as string])),
      )
    }
    if (isBoundOn(db, blockId, propertyId)) {
      receipt.hidden =
        db.prepare('INSERT OR IGNORE INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, ?)').run(blockId, propertyId, now).changes > 0
    }
  })()
  ctx.requestOrgSync()
  return receipt
}

/** Undo of `hideBlockField`: the field's rows come back as they were, and it shows again. */
export function unhideBlockField(ctx: Ctx, receipt: HiddenBlockField): void {
  const { db } = ctx
  const insert = (table: string, row: Record<string, unknown>) => {
    const cols = Object.keys(row)
    db.prepare(`INSERT OR REPLACE INTO ${quoteIdent(table)} (${cols.map(quoteIdent).join(', ')}) VALUES (${placeholders(cols.length)})`).run(
      ...cols.map((c) => row[c] as never),
    )
  }
  db.transaction(() => {
    if (receipt.hidden) {
      db.prepare('DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').run(receipt.blockId, receipt.propertyId)
    }
    if (receipt.row !== null) {
      insert('block_properties', receipt.row)
      const exists = db.prepare('SELECT 1 FROM blocks WHERE id = ?')
      for (const v of receipt.values) {
        // A value's node gone since leaves its text.
        const ref = v['ref_block_id'] as string | null
        insert('block_property_values', { ...v, ref_block_id: ref !== null && exists.get(ref) !== undefined ? ref : null })
      }
      reconcileLibraryFilingOf(ctx, valueTargets(db, [receipt.blockId]))
    }
  })()
  ctx.requestOrgSync()
}

export function removePropertyValue(ctx: Ctx, valueId: string): void {
  const { db } = ctx
  const now = nowMs()
  const propertyId = pluckGet<string>(db, 'SELECT property_id FROM block_property_values WHERE id = ?', valueId) ?? null
  const named = pluckGet<string | null>(db, 'SELECT ref_block_id FROM block_property_values WHERE id = ?', valueId) ?? null
  db.prepare('DELETE FROM block_property_values WHERE id = ?').run(valueId)
  // The node it named has one place fewer (docs/plans/exact-clones.md).
  if (named !== null) reconcileLibraryFiling(ctx, named)
  if (propertyId !== null) {
    const firstValue = pluckGet<string>(db, 'SELECT value FROM block_property_values WHERE property_id = ? ORDER BY position ASC LIMIT 1', propertyId) ?? ''
    db.prepare('UPDATE block_properties SET value = ?, updated_at = ? WHERE id = ?').run(firstValue, now, propertyId)
    // A mapped field left empty unticks its box (T9).
    syncBoxFromFieldRow(db, propertyId, now)
  }
  ctx.requestOrgSync()
}

export function reorderPropertyValues(ctx: Ctx, propertyId: string, valueIds: string[]): void {
  const { db } = ctx
  const now = nowMs()
  const update = db.prepare('UPDATE block_property_values SET position = ?, updated_at = ? WHERE id = ? AND property_id = ?')
  // (property_id, position) is UNIQUE, and SQLite checks it row by row, so
  // writing the final positions straight away collides on any swap: moving
  // the second of three values down sets the third to 1 while the second
  // still holds it. Park every row on a negative position first — no live
  // row has one — then write the real order.
  db.transaction(() => {
    valueIds.forEach((vid, i) => {
      update.run(-1 - i, now, vid, propertyId)
    })
    valueIds.forEach((vid, i) => {
      update.run(i, now, vid, propertyId)
    })
  })()
  ctx.requestOrgSync()
}

// A value is offered while a holder outside the Trash holds it. A value has
// no place of its own, so a page's values stay out of the trash when the
// page goes there, and they were offered (your Morphine Band page,
// 2026-11-18). A value reading what the cell reads is left out. Values
// reading alike are one row, a node with a place before a value's own text:
// the list shows text alone, so a rating's "4" on every page was a column
// of identical rows.
const PROPERTY_VALUE_SUGGESTIONS_SQL = `WITH found AS (
       SELECT DISTINCT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
              EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id) AS placed
         FROM blocks b
         JOIN block_property_values bpv ON bpv.ref_block_id = b.id
         JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.property_id = ?
           AND bp.block_id NOT IN (SELECT block_id FROM trash)
           AND (? IS NULL OR b.id != ?)
           AND b.id NOT IN (SELECT block_id FROM trash)
           AND TRIM(b.content) != ''
           AND TRIM(b.content) != TRIM(?)
           AND NOT (instr(b.content, '[[id:') > 0
                    AND NOT EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id))
           AND (? IS NULL OR b.rowid IN (SELECT rowid FROM search_words WHERE search_words MATCH ?))
     ), alike AS (
       SELECT *,
              ROW_NUMBER() OVER (PARTITION BY TRIM(content) ORDER BY placed DESC, updated_at DESC) AS nth,
              MAX(updated_at) OVER (PARTITION BY TRIM(content)) AS latest
         FROM found
     )
     SELECT id, content, type, created_at, updated_at, kind
       FROM alike
       WHERE nth = 1
       ORDER BY latest DESC
       LIMIT 8`

export function propertyValueSuggestions(ctx: Ctx, propertyDefId: string, query: string, excludeBlockId: string | null): Block[] {
  // What was typed, by the search rule (S5): a value's words, each typed
  // word a beginning or one of its forms. `query` is what the cell reads.
  // better-sqlite3 binds positionally, so each repeat is supplied again.
  const match = matchQuery(typedWords(query), PICKER_SCOPE)
  const rows = rawAll(ctx.db, PROPERTY_VALUE_SUGGESTIONS_SQL, propertyDefId, excludeBlockId, excludeBlockId, query, match, match ?? '')
  return rows.map((row) => ({
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }))
}

/**
 * Suggestions for a property value field — returns blocks already used as
 * values for the same property definition anywhere in the workspace,
 * optionally filtered by a substring of the block's content. Drives the
 * "pick from prior values" picker; selecting a result rebinds this value's
 * ref_block_id to the chosen block via `rebindPropertyValueRef`.
 *
 * Another cell's own mixed content ("Directed by @Chen Ka-wing", an unplaced
 * block holding a pill) is left out: it is that cell's text, and picking it
 * would share one block between two cells.
 */
export function getPropertyValueSuggestions(ctx: Ctx, propertyDefId: string, query: string, excludeBlockId: string | null): Block[] {
  return propertyValueSuggestions(ctx, propertyDefId, query, excludeBlockId)
}

/**
 * A value row's copy of its definition's source (Values · nodes only) and
 * of the system variable it shows live.
 */
function valueRowSource(
  ctx: Ctx,
  defId: string | null,
  type: PrimitiveType,
  mode: ValuesMode,
): Pick<BlockProperty, 'propertySourceTag' | 'propertyHasSource' | 'propertySetBy'> {
  if (defId === null) return { propertySourceTag: null, propertyHasSource: false, propertySetBy: null }
  const { hasSource, sourceTag } = sourceOf(ctx, defId, type, mode)
  const setBy = statement(ctx.db, 'SELECT set_by FROM property_definitions WHERE id = ?', { pluck: true }).get(defId)
  return { propertySourceTag: sourceTag, propertyHasSource: hasSource, propertySetBy: liveVariable(setBy, type) }
}
