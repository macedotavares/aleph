// A property's own formula works out the property for each node that has it
// (FX4, docs/plans/fx4-formulas-in-fields.md 2.8), so a property picked in it
// with `@`, or pointed at by its row or by one node's value of it, means
// that node's own value, `[@link]`, as `[` writes it (backlog #1556). Here
// the picker and pointing read those properties, each fitting the place by
// what its type yields (the fit rule's `field` case): the properties of the
// tags that have it, the property itself left out, and the property each
// node found or pointed at stands for. A property's name as text is typed in
// quotes. Anywhere else a property's row is a row like any other.
//
// A tag's text formula (backlog #31, D1) reads the row it builds alone: the
// picker offers no node there, and its `[@…]` are the tag's fields you fill
// in, the inherited ones first.

import { fieldCellKind, fitAs, rankByWords, type FormulaCandidate, type FormulaFitNode, type FormulaSlotShape, type PrimitiveType } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { BINDING_TAGS } from './formula-fields.js'
import { fieldSetBy } from './property-definitions.js'
import { effectiveFieldIds } from './tag-lineage.js'
import type { Ctx } from './context.js'

/** How many properties the list offers at most. */
const CANDIDATES = 20

const LIVE = 'NOT IN (SELECT block_id FROM trash)'

/** A property as the picker and pointing name it, and what the fit rule reads of it. */
export interface OwnField {
  readonly id: string
  readonly name: string
  readonly type: PrimitiveType
  readonly fit: FormulaFitNode
}

type DefRow = [id: string, name: string, type: PrimitiveType, setBy: string | null]

/** The live definitions named, with their names, types and what sets them. */
const DEFS =
  'SELECT pd.id, b.content, pd.type, pd.set_by FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
  `WHERE pd.id IN (SELECT value FROM json_each(?)) AND pd.id ${LIVE}`

/** Of the nodes named, each that stands for a live property: a definition itself, or a value one node holds of it. */
const STANDING =
  'SELECT j.value, pd.id, b.content, pd.type, pd.set_by FROM json_each(?) j ' +
  'JOIN property_definitions pd ON pd.id = COALESCE((SELECT d.id FROM property_definitions d WHERE d.id = j.value), ' +
  '(SELECT bp.property_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = j.value LIMIT 1)) ' +
  `JOIN blocks b ON b.id = pd.id WHERE pd.id ${LIVE}`

function ownField([id, name, type, setBy]: DefRow): OwnField {
  return { id, name, type, fit: { cell: fieldCellKind(type, fieldSetBy(setBy, type)), rows: 0, search: false, field: true } }
}

/** Of `ids`, each that stands for a property, with it, in one statement. */
export function standingFields(ctx: Ctx, ids: readonly string[]): Map<string, OwnField> {
  if (ids.length === 0) return new Map()
  const rows = statement(ctx.db, STANDING, { raw: true }).all(JSON.stringify(ids)) as Array<[string, ...DefRow]>
  return new Map(rows.map(([at, ...def]) => [at, ownField(def)]))
}

/**
 * What the picker offers as `[@…]` in the formula of `column` for what is
 * typed: the properties of the tags that have it in binding order, then those
 * the nodes found stand for (`found`), each once, the property itself left
 * out; those that fit `slot`, matched by name, up to 20, with no value, since
 * the formula is every node's.
 */
export function ownFieldCandidates(ctx: Ctx, column: string, query: string, slot: FormulaSlotShape, found: ReadonlyMap<string, OwnField>): FormulaCandidate[] {
  const bound = tagsBinding(ctx, column).filter((d) => d !== column)
  const rows = bound.length === 0 ? [] : (statement(ctx.db, DEFS, { raw: true }).all(JSON.stringify(bound)) as DefRow[])
  const byId = new Map(rows.map((row) => [row[0], ownField(row)]))
  for (const field of found.values()) if (field.id !== column && !byId.has(field.id)) byId.set(field.id, field)
  const ordered = [...bound.flatMap((d) => byId.get(d) ?? []), ...[...byId.values()].filter((f) => !bound.includes(f.id))]
  return listed(ordered, query, slot)
}

/** The properties of the tags binding `def`, each tag's in binding order. */
export function tagsBinding(ctx: Ctx, def: string): string[] {
  const tags = statement(ctx.db, `SELECT tag FROM (${BINDING_TAGS}) ORDER BY tag`, { pluck: true }).all({ def }) as string[]
  return [...new Set(tags.flatMap((tag) => effectiveFieldIds(ctx.db, tag)))]
}

/**
 * The fields a tag's text formula reads (backlog #31, D1, D2): the tag's,
 * the inherited ones first in T7's order, those you fill in alone, since one a
 * formula or a variable sets is refused there. In one statement past the
 * tag's lineage, which is cached.
 */
export function titleFields(ctx: Ctx, tag: string): OwnField[] {
  const name = statement(ctx.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(tag) as string | undefined
  const bound = name === undefined ? [] : effectiveFieldIds(ctx.db, name)
  const rows = bound.length === 0 ? [] : (statement(ctx.db, DEFS, { raw: true }).all(JSON.stringify(bound)) as DefRow[])
  const byId = new Map(rows.filter(([, , type, setBy]) => fieldSetBy(setBy, type) === null).map((row) => [row[0], ownField(row)]))
  return bound.flatMap((d) => byId.get(d) ?? [])
}

/** What the picker offers as `[@…]` in the text formula of `tag`: its fields you fill in that fit `slot`, matched by name, up to 20. */
export function titleFieldCandidates(ctx: Ctx, tag: string, query: string, slot: FormulaSlotShape): FormulaCandidate[] {
  return listed(titleFields(ctx, tag), query, slot)
}

/** Of `fields`, those that fit `slot`, matched by name, up to 20, each as `[@…]` with no value, since the formula is every node's. */
function listed(fields: readonly OwnField[], query: string, slot: FormulaSlotShape): FormulaCandidate[] {
  return rankByWords(
    fields.filter((f) => fitAs(f.fit, slot) !== null),
    query.trim(),
    (f) => f.name,
    0,
  )
    .slice(0, CANDIDATES)
    .map(({ item }) => ({ id: item.id, label: item.name, as: 'field', ancestors: [], tags: [] }))
}
