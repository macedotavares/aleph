// The rows' toolbar over a selection (backlog #112, docs/plans/rows-toolbar.md,
// parts 2 and 3): the tags and the fields the selected blocks hold, read in
// one call, and a field set on every selected block that can take it
// (docs/plans/properties-on-a-selection.md), as one call whose receipt its
// undo reads. Repeat (#144) sets a field through the same
// call. Both writes run in steps (`write-line.ts`) from `LONG_ROWS` blocks.

import {
  formatDateValue,
  parseDateValue,
  type GroupTaken,
  type SelectionFacts,
  type SelectionField,
  type SetFieldReceipt,
  type SetFieldRequest,
  type SetFieldRow,
  type PrimitiveType,
  type ValuesMode,
  now,
  present,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import { addPropertyValue, putFieldRowsBack, removePropertyValue } from './block-properties.js'
import { inFieldSql } from './node-places.js'
import { takeAwayMade } from './take-away.js'
import { bringBackRemovedNode, removeValue } from './value-removal.js'
import { setDatePropertyValue } from './date-values.js'
import { ownRef } from './field-from-parent.js'
import { groupKeys } from './views.js'
import { propertyTakers } from './property-takers.js'
import { effectiveFieldIds } from './tag-lineage.js'
import { stripOrgLinks } from './org-links.js'
import { ensureFieldRow, fieldRowId, holdsAnotherByName } from './tag-fields.js'
import { syncBoxFromFieldRow } from './tag-tasks.js'
import { createPropertyDefinition } from './property-definitions.js'
import { restoreBlock, trashBlock } from './trash.js'
import { runSteps } from './write-line.js'
import { AppError, type Ctx, type WriteSteps } from './context.js'
import { assertNotShared } from './shared-guard.js'

interface Definition {
  name: string
  type: PrimitiveType
  valuesMode: ValuesMode
  /** A formula or a variable sets it: no one's to fill. */
  setBy: boolean
}

function definition(ctx: Ctx, propertyId: string): Definition | null {
  const row = statement(
    ctx.db,
    `SELECT b.content AS name, pd.type AS type, pd.values_mode AS mode, pd.set_by IS NOT NULL AS setBy
       FROM property_definitions pd JOIN blocks b ON b.id = pd.id
      WHERE pd.id = ? AND pd.id NOT IN (SELECT block_id FROM trash)`,
  ).get(propertyId) as { name: string; type: PrimitiveType; mode: ValuesMode; setBy: number } | undefined
  return row === undefined ? null : { name: row.name, type: row.type, valuesMode: row.mode, setBy: row.setBy !== 0 }
}

/** What the blocks that have a field hold, from each one's values read as text. */
function summary(seen: ReadonlySet<string>, firstRef: string | null): SelectionField['value'] {
  if (seen.size !== 1) return { kind: 'mixed' }
  const only = JSON.parse([...seen][0] ?? '[]') as string[]
  if (only.length === 0) return { kind: 'empty' }
  if (only.length > 1) return { kind: 'mixed' }
  return { kind: 'same', label: only[0] ?? '', refBlockId: firstRef }
}

/** One value of a property some selected block holds a row of; `valueId` null for a row with none. */
interface HeldValue {
  blockId: string
  propertyId: string
  valueId: string | null
  value: string | null
  ref: string | null
  content: string | null
}

/** Each block's properties it holds a row of, in the order they were made, each with its values' texts and the node the first names. */
function heldByBlock(ctx: Ctx, asked: string): Map<string, Map<string, { labels: string[]; ref: string | null }>> {
  const rows = statement(
    ctx.db,
    `SELECT bp.block_id AS blockId, bp.property_id AS propertyId, v.id AS valueId, v.value AS value, v.ref_block_id AS ref, vb.content AS content
       FROM json_each(?) j
      CROSS JOIN block_properties bp ON bp.block_id = j.value
       LEFT JOIN block_property_values v ON v.property_id = bp.id
       LEFT JOIN blocks vb ON vb.id = v.ref_block_id
      WHERE bp.property_id IS NOT NULL
      ORDER BY j.key, bp.created_at, bp.rowid, v.position`,
  ).all(asked) as HeldValue[]
  const out = new Map<string, Map<string, { labels: string[]; ref: string | null }>>()
  for (const r of rows) {
    const block = out.get(r.blockId) ?? new Map<string, { labels: string[]; ref: string | null }>()
    out.set(r.blockId, block)
    const field = block.get(r.propertyId) ?? { labels: [], ref: r.ref }
    block.set(r.propertyId, field)
    // A value that follows its node is stored empty (EA15b part 2): its node's text names it.
    if (r.valueId !== null) field.labels.push(r.value !== null && r.value !== '' ? r.value : stripOrgLinks(r.content ?? ''))
  }
  return out
}

/** Each asked block's entries of a two-column read, in the order read. */
function byBlock(ctx: Ctx, sql: string, asked: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [blockId, entry] of statement(ctx.db, sql, { raw: true }).all(asked) as Array<[string, string]>) {
    const list = out.get(blockId) ?? []
    list.push(entry)
    out.set(blockId, list)
  }
  return out
}

/** The properties among `ids` a value can be set on by hand: live definitions no formula or variable sets. */
function settableDefinitions(ctx: Ctx, ids: readonly string[]): Map<string, Definition> {
  const rows = statement(
    ctx.db,
    `SELECT pd.id AS id, b.content AS name, pd.type AS type, pd.values_mode AS mode
       FROM json_each(?) j CROSS JOIN property_definitions pd ON pd.id = j.value CROSS JOIN blocks b ON b.id = pd.id
      WHERE pd.set_by IS NULL AND pd.id NOT IN (SELECT block_id FROM trash)`,
  ).all(JSON.stringify(ids)) as Array<{ id: string; name: string; type: PrimitiveType; mode: ValuesMode }>
  return new Map(rows.map((r) => [r.id, { name: r.name, type: r.type, valuesMode: r.mode, setBy: false }]))
}

/**
 * The properties each of `ids` shows that a value can be set on: those its
 * tags give it and it doesn't hide, then those it holds a row of. The tags'
 * properties are worked out once for each distinct list of tags.
 */
function shownByBlock(
  ctx: Ctx,
  ids: readonly string[],
  tagsOf: ReadonlyMap<string, string[]>,
  hiddenOf: ReadonlyMap<string, string[]>,
  held: ReadonlyMap<string, ReadonlyMap<string, unknown>>,
): Map<string, string[]> {
  const given = new Map<string, string[]>()
  const fromTags = (tags: readonly string[]): string[] => {
    const key = JSON.stringify(tags)
    const known = given.get(key) ?? [...new Set(tags.flatMap((tag) => effectiveFieldIds(ctx.db, tag)))]
    given.set(key, known)
    return known
  }
  return new Map(
    ids.map((id) => {
      const hidden = new Set(hiddenOf.get(id))
      const shown = fromTags(tagsOf.get(id) ?? []).filter((pid) => !hidden.has(pid))
      return [id, [...new Set([...shown, ...(held.get(id)?.keys() ?? [])])]]
    }),
  )
}

/**
 * The tags and the fields the selected blocks hold (`selection_facts`): each
 * tag with the blocks that carry it, each field a value can be set on with the
 * blocks that have it and what they hold, the same value, "mixed", or none,
 * and the blocks that can take a property (`property-takers.ts`). The
 * statements it runs don't grow with the blocks.
 */
export function selectionFacts(ctx: Ctx, blockIds: readonly string[]): SelectionFacts {
  const ids = [...new Set(blockIds)]
  const asked = JSON.stringify(ids)
  const tagsOf = byBlock(ctx, 'SELECT bt.block_id, bt.tag FROM json_each(?) j CROSS JOIN block_tags bt ON bt.block_id = j.value ORDER BY j.key, bt.tag', asked)
  const hiddenOf = byBlock(ctx, 'SELECT h.block_id, h.property_id FROM json_each(?) j CROSS JOIN block_hidden_fields h ON h.block_id = j.value', asked)
  const held = heldByBlock(ctx, asked)
  const shownOf = shownByBlock(ctx, ids, tagsOf, hiddenOf, held)
  const defs = settableDefinitions(ctx, [...new Set([...shownOf.values()].flat())])
  const tags = new Map<string, string[]>()
  const fields = new Map<string, { def: Definition; blockIds: string[]; seen: Set<string>; ref: string | null }>()
  for (const [blockId, shown] of shownOf) {
    for (const tag of tagsOf.get(blockId) ?? []) tags.set(tag, [...(tags.get(tag) ?? []), blockId])
    for (const pid of shown) {
      const def = defs.get(pid)
      if (def === undefined) continue
      const own = held.get(blockId)?.get(pid)
      const field = fields.get(pid) ?? { def, blockIds: [], seen: new Set<string>(), ref: own?.ref ?? null }
      field.blockIds.push(blockId)
      field.seen.add(JSON.stringify(own?.labels ?? []))
      fields.set(pid, field)
    }
  }
  return {
    tags: [...tags].map(([tag, carriers]) => ({ tag, blockIds: carriers })),
    fields: [...fields].map(([propertyId, { def, blockIds: having, seen, ref }]) => ({
      propertyId,
      name: def.name,
      type: def.type,
      valuesMode: def.valuesMode,
      blockIds: having,
      value: summary(seen, ref),
    })),
    takers: [...propertyTakers(ctx, ids)],
  }
}

/** `setFieldOnBlocks` in one go: under `LONG_ROWS` blocks. */
export function setFieldOnBlocks(ctx: Ctx, request: SetFieldRequest): SetFieldReceipt {
  const out = ctx.db.transaction(() => runSteps(setFieldOnBlocksSteps(ctx, request).steps))()
  ctx.requestOrgSync()
  return out
}

/**
 * A field set on blocks (`set_field_on_blocks`): on each block that can take
 * it (`property-takers.ts`), its values go and the one given takes their
 * place, one value whatever the field takes; a block that lacks the field
 * gains it. Left as they are and counted in `asked`: a block that can't take a
 * property, and one holding another field of the name. A new property
 * (`make`) is made at the first block that takes it, in this same write. The
 * receipt holds each changed block's field row, values and hidden mark as
 * they were, for `undoSetFieldOnBlocks`. A block a step.
 */
export function setFieldOnBlocksSteps(ctx: Ctx, request: SetFieldRequest): WriteSteps<SetFieldReceipt> {
  assertNotShared(ctx, request.blockIds)
  const { db } = ctx
  const { value, refBlockId, make, group } = request
  if (group !== undefined && request.propertyId !== null) return takeGroupSteps(ctx, request.propertyId, request.blockIds, group)
  const asked = make === undefined ? givenProperty(ctx, request.propertyId) : null
  const date = asked?.type === 'date' ? parseDateValue(value) : null
  if (asked?.type === 'date' && date === null) throw AppError.invalidInput(`not a date value: ${value}`)
  const name = make ?? asked?.name ?? ''
  const ids = [...new Set(request.blockIds)]
  const madeRef = statement(db, 'SELECT ref_block_id FROM block_property_values WHERE id = ?', { pluck: true })
  const write = (field: Field): { valueId: string; made: string | null } => {
    // A Date's own block holds its Org stamp, as its picker writes it.
    const added = addPropertyValue(ctx, field, date === null ? value : '', date === null ? refBlockId : null)
    if (date !== null) setDatePropertyValue(ctx, added.id, formatDateValue(date))
    return { valueId: added.id, made: refBlockId === null || date !== null ? (madeRef.get(added.id) as string | null) : null }
  }
  function* steps(): Generator<number, SetFieldReceipt, void> {
    const rows: SetFieldRow[] = []
    // The property, and whether a block's tags give it: read at the first block that takes it, before its write.
    let target: { id: string; source: (blockId: string) => Source } | null = null
    let done = 0
    for (const blockId of ids) {
      if (propertyTakers(ctx, [blockId]).size > 0 && !holdsAnotherByName(db, blockId, request.propertyId, name)) {
        if (target === null) {
          const id = make === undefined ? present(request.propertyId) : madeProperty(ctx, request.propertyId, make)
          target = { id, source: sourceOn(ctx, id, ids) }
        }
        rows.push(setOn(ctx, blockId, target.id, write, target.source(blockId)))
      }
      yield ++done
    }
    return { propertyId: target?.id ?? request.propertyId, asked: ids.length, rows, madeProperty: make !== undefined && target !== null }
  }
  return { kind: 'change', total: ids.length, steps: steps() }
}

/** The property a set names, refused before anything is written when it is gone or no one's to fill. */
function givenProperty(ctx: Ctx, propertyId: string | null): Definition {
  if (propertyId === null) throw AppError.invalidInput('no property to set')
  const def = definition(ctx, propertyId)
  if (def === null) throw AppError.notFound(propertyId)
  if (def.setBy) throw AppError.invalidInput('a formula or a variable sets this field')
  return def
}

/**
 * The property a set makes, as Add property… makes it: a new one, and on a
 * redo the one `was` names, brought back from the Trash or still there.
 */
function madeProperty(ctx: Ctx, was: string | null, name: string): string {
  if (was !== null) {
    if (definition(ctx, was) !== null) return was
    if (statement(ctx.db, 'SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL').get(was) !== undefined) {
      restoreBlock(ctx, was)
      return was
    }
  }
  return createPropertyDefinition(ctx, name, 'free', true).id
}

type Source = 'tag' | 'adhoc'

/** Whether a tag of a block gives it `propertyId`, the tags that do worked out once for the blocks asked. */
function sourceOn(ctx: Ctx, propertyId: string, blockIds: readonly string[]): (blockId: string) => Source {
  const { db } = ctx
  const carried = statement(db, 'SELECT DISTINCT bt.tag FROM json_each(?) j CROSS JOIN block_tags bt ON bt.block_id = j.value', { pluck: true }).all(
    JSON.stringify(blockIds),
  ) as string[]
  const giving = JSON.stringify(carried.filter((tag) => effectiveFieldIds(db, tag).includes(propertyId)))
  const tagged = statement(db, 'SELECT 1 FROM block_tags WHERE block_id = ? AND tag IN (SELECT value FROM json_each(?))')
  return (blockId) => (tagged.get(blockId, giving) === undefined ? 'adhoc' : 'tag')
}

/** A block's field, by its row's id. */
interface Field {
  id: string
  blockId: string
  propertyId: string
}

/**
 * The field set on one block: its values go, the one `write` writes takes their
 * place. `source` given, the field's row is made here, so the write needn't ask
 * the block's tags.
 */
function setOn(ctx: Ctx, blockId: string, propertyId: string, write: (field: Field) => { valueId: string; made: string | null }, source?: Source): SetFieldRow {
  const { db } = ctx
  // Read before anything is written: a field that gets a row is shown.
  const hidden = statement(db, 'SELECT 1 FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').get(blockId, propertyId) !== undefined
  const row =
    (statement(db, 'SELECT * FROM block_properties WHERE block_id = ? AND property_id = ?').get(blockId, propertyId) as Record<string, unknown> | undefined) ??
    null
  const values =
    row === null
      ? []
      : (statement(db, 'SELECT * FROM block_property_values WHERE property_id = ? ORDER BY position').all(row['id']) as Array<Record<string, unknown>>)
  // A value's node that lived in it alone goes to the Trash, as a removed value's does.
  const trashed = values.flatMap((v) => {
    const node = removeValue(ctx, v['id'] as string, true).trashed
    return node === null ? [] : [node]
  })
  const field = { id: row === null ? fieldRowId(blockId, propertyId) : (row['id'] as string), blockId, propertyId }
  if (source !== undefined) ensureFieldRow(db, field, now(), source)
  return { blockId, ...write(field), hidden, row, values, trashed }
}

/**
 * The value of a group given to rows put in it by hand (`SetFieldRequest.group`):
 * the node the group is, or the value of a row in it, copied. A row in the
 * group already keeps its values, and nothing is written where the field is
 * gone, a formula or a variable sets it, or no row near by is in the group.
 */
function takeGroupSteps(ctx: Ctx, propertyId: string, blockIds: readonly string[], { key, like }: GroupTaken): WriteSteps<SetFieldReceipt> {
  const { db } = ctx
  const ids = [...new Set(blockIds)]
  const def = definition(ctx, propertyId)
  const keys = groupKeys(db, propertyId, [...ids, ...like])
  const value =
    def === null || def.setBy || key === ''
      ? null
      : groupValue(
          ctx,
          propertyId,
          key,
          like.find((id) => keys.get(id) === key),
        )
  function* steps(): Generator<number, SetFieldReceipt, void> {
    const rows: SetFieldRow[] = []
    let done = 0
    for (const blockId of ids) {
      if (value !== null && keys.get(blockId) !== key) {
        rows.push(
          setOn(ctx, blockId, propertyId, (field) => {
            const ref = ownRef(ctx, value.ref, now(), value.ref === key)
            return { valueId: addPropertyValue(ctx, field, value.text, ref).id, made: ref === value.ref ? null : ref }
          }),
        )
      }
      yield ++done
    }
    return { propertyId, asked: ids.length, rows, madeProperty: false }
  }
  return { kind: 'change', total: ids.length, steps: steps() }
}

/** A group's value as the index holds it: a node's key names it, and any other is read from `like`, a row in the group. */
function groupValue(ctx: Ctx, propertyId: string, key: string, like: string | undefined): { text: string; ref: string | null } | null {
  const node = statement(ctx.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(key) as string | undefined
  if (node !== undefined) return { text: stripOrgLinks(node), ref: key }
  if (like === undefined) return null
  const first = statement(
    ctx.db,
    `SELECT v.value AS text, v.ref_block_id AS ref FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
      WHERE bp.block_id = ? AND bp.property_id = ? ORDER BY v.position, v.rowid LIMIT 1`,
  ).get(like, propertyId) as { text: string; ref: string | null } | undefined
  return first ?? null
}

/** `undoSetFieldOnBlocks` in one go. */
export function undoSetFieldOnBlocks(ctx: Ctx, receipt: SetFieldReceipt): void {
  ctx.db.transaction(() => {
    runSteps(undoSetFieldOnBlocksSteps(ctx, receipt).steps)
  })()
  ctx.requestOrgSync()
}

/**
 * The undo of `setFieldOnBlocks` (`undo_set_field_on_blocks`): on each block
 * it changed, the value it set goes, and the field's row, values and hidden
 * mark come back as they were; a row the set made goes with its value. A
 * property the set made goes to the Trash after the last block, unless a block
 * or a tag uses it by then. A block a step.
 */
export function undoSetFieldOnBlocksSteps(ctx: Ctx, receipt: SetFieldReceipt): WriteSteps<void> {
  assertNotShared(
    ctx,
    receipt.rows.map((row) => row.blockId),
  )
  const { db } = ctx
  const valueExists = statement(db, 'SELECT 1 FROM block_property_values WHERE id = ?')
  const held = statement(db, `SELECT ${inFieldSql('?')} OR EXISTS (SELECT 1 FROM placements WHERE block_id = ?)`, { pluck: true })
  const dropMade = statement(
    db,
    'DELETE FROM block_properties WHERE block_id = ? AND property_id = ? AND id NOT IN (SELECT property_id FROM block_property_values)',
  )
  const hide = statement(db, 'INSERT OR IGNORE INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, ?)')
  const used = statement(
    db,
    'SELECT EXISTS (SELECT 1 FROM block_properties WHERE property_id = @id) OR EXISTS (SELECT 1 FROM tag_properties WHERE property_id = @id)',
    { pluck: true },
  )
  function* steps(): Generator<number, void, void> {
    const { propertyId } = receipt
    let done = 0
    for (const { blockId, valueId, hidden, row, values, made, trashed } of receipt.rows) {
      if (valueExists.get(valueId) !== undefined) removePropertyValue(ctx, valueId)
      // The value's own node the set made goes with it, for good while nothing holds it.
      if (made !== null && held.get(made, made) === 0) takeAwayMade(ctx, made)
      for (const id of trashed) bringBackRemovedNode(ctx, id)
      if (row === null) dropMade.run(blockId, propertyId)
      else {
        putFieldRowsBack(ctx, row, values)
        // A field a tag maps the checkbox onto ticks it back as it was (T9).
        syncBoxFromFieldRow(db, row['id'] as string, now())
      }
      if (hidden) hide.run(blockId, propertyId, now())
      yield ++done
    }
    if (receipt.madeProperty && propertyId !== null && used.get({ id: propertyId }) === 0) trashBlock(ctx, propertyId)
  }
  return { kind: 'change', total: receipt.rows.length, steps: steps() }
}
