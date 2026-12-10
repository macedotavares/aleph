// The properties the formula picker offers inside a field's brackets (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.15): `[@Pr` or `[[Invoices]][Pr`.
// Whose properties the brackets read decides the list, matched by name as
// the picker matches words (`rankByWords`), up to 20:
// - THIS in a formula value: its holder's, in the order its Properties list
//   them, the value's own property left out;
// - THIS in a property's own formula: the properties of the tags binding the
//   definition, in binding order, the definition left out;
// - THIS in a formula row, and a link to a single node: its own properties;
// - a link to a tag: the tag's, in binding order;
// - a link to a search node or a node with rows, and CHILDREN and ABOVE:
//   the properties of the first 200 rows, the most common first.
// THIS and a single node give each property's value there, as the formula
// would read it (`fieldNow`), kept nowhere. Each read is a few statements
// whatever the workspace's size; a tag's bindings come from the lineage's
// cache.

import { rankByWords, type FormulaCaret, type FormulaFieldCandidate, type KeptFormula, type PrimitiveType } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { getBlockProperties } from './block-properties.js'
import { BINDING_TAGS } from './formula-fields.js'
import { listKindOf } from './formula-tag-lists.js'
import { firstPlace } from './formula-world.js'
import { searchResultIds } from './search.js'
import { effectiveFieldIds } from './tag-lineage.js'
import type { Ctx } from './context.js'

/** Whose properties a field's brackets read: THIS, a link's node, its rows, or the rows above. */
export type FormulaFieldOf = NonNullable<FormulaCaret['field']>['of']

/** How many properties the list holds at most, and the rows read for the properties a list's rows have. */
const CANDIDATES = 20
const ROWS = 200

/** A property definition as the list names it. */
interface Def {
  readonly id: string
  readonly name: string
  readonly type: PrimitiveType
}

/** Whose properties the list shows, in order, and the node whose values show beside them. */
interface Source {
  readonly defs: readonly string[]
  readonly holder: string | null
}

const LIVE = 'NOT IN (SELECT block_id FROM trash)'

/** The definition a formula row sits under, when it is a property's own formula. */
const COLUMN_OF = `SELECT p.parent_id FROM placements p JOIN property_definitions pd ON pd.id = p.parent_id WHERE p.block_id = ? AND p.parent_id ${LIVE} LIMIT 1`

/** A formula value's first live holder and the property holding it. */
const VALUE_OF =
  'SELECT bp.block_id, bp.property_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
  `WHERE v.ref_block_id = ? AND bp.block_id ${LIVE} ORDER BY bp.created_at, bp.rowid LIMIT 1`

const ROWS_FIRST = `SELECT p.block_id FROM placements p WHERE p.parent_id = ? AND p.block_id ${LIVE} ORDER BY p.position, p.rowid LIMIT ${String(ROWS)}`
const ROWS_ABOVE =
  `SELECT p.block_id FROM placements p WHERE p.parent_id = ? AND p.block_id ${LIVE} ` +
  `AND (p.position < ? OR (p.position = ? AND p.rowid < ?)) ORDER BY p.position DESC, p.rowid DESC LIMIT ${String(ROWS)}`

/** The rows' tags and their own properties, in one statement each, in the order a node's Properties list them. */
const ROWS_TAGS = 'SELECT block_id, tag FROM block_tags WHERE block_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, rowid'
const ROWS_DEFS =
  'SELECT block_id, property_id FROM block_properties WHERE block_id IN (SELECT value FROM json_each(?)) AND property_id IS NOT NULL ORDER BY created_at, rowid'

const DEFS_NAMED =
  'SELECT pd.id, b.content, pd.type FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
  `WHERE pd.id IN (SELECT value FROM json_each(?)) AND pd.id ${LIVE}`
const DEFS_ALL = `SELECT pd.id, b.content, pd.type FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE pd.id ${LIVE} ORDER BY b.content`

/**
 * The properties a field's brackets in the formula `self` offer for what is
 * typed in them, up to 20, each with its value on the node the brackets
 * read where that is one node.
 */
export async function formulaFieldCandidates(ctx: Ctx, self: string, of: FormulaFieldOf, query: string): Promise<FormulaFieldCandidate[]> {
  const source = await sourceOf(ctx, self, of)
  const defs = source === null ? allDefs(ctx) : namedDefs(ctx, source.defs)
  const ranked = rankByWords(defs, query.trim(), (d) => d.name, 0)
    .slice(0, CANDIDATES)
    .map((r) => r.item)
  const holder = source?.holder ?? null
  return ranked.map((d): FormulaFieldCandidate => {
    const value: KeptFormula | undefined = holder === null ? undefined : ctx.formulas?.fieldNow(ctx, holder, d.id)
    return value === undefined ? d : { ...d, value }
  })
}

/** Whose properties the brackets read, in order; null where no node's are known, so every property is offered. */
async function sourceOf(ctx: Ctx, self: string, of: FormulaFieldOf): Promise<Source | null> {
  const db = ctx.db
  const column = statement(db, COLUMN_OF, { pluck: true }).get(self) as string | undefined
  if (column !== undefined) {
    // A property's own formula reads each node that has the property: THIS
    // is any of them, CHILDREN and ABOVE any node's rows (taken default).
    return of === 'this' ? { defs: tagsBinding(ctx, column).filter((d) => d !== column), holder: null } : null
  }
  const value = statement(db, VALUE_OF, { raw: true }).get(self) as [string, string] | undefined
  const node = value?.[0] ?? self
  if (of === 'this') {
    const own = ownDefs(ctx, node).filter((d) => d !== value?.[1])
    return { defs: own, holder: node }
  }
  if (of === 'children') return { defs: commonDefs(ctx, rowIds(ctx, node)), holder: null }
  if (of === 'above') return { defs: commonDefs(ctx, rowsAbove(ctx, node)), holder: null }
  return linked(ctx, of.link)
}

/** A link's node: a tag's bindings, a list's rows' properties, or one node's own with its values. */
async function linked(ctx: Ctx, id: string): Promise<Source> {
  const kind = listKindOf(ctx.db, id)
  if (kind.kind === 'gone') return { defs: [], holder: null }
  if (kind.kind === 'tag') {
    const name = statement(ctx.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
    return { defs: effectiveFieldIds(ctx.db, name), holder: null }
  }
  if (kind.kind === 'search') return { defs: commonDefs(ctx, (await searchResultIds(ctx, id)).slice(0, ROWS)), holder: null }
  const rows = rowIds(ctx, id)
  return rows.length > 0 ? { defs: commonDefs(ctx, rows), holder: null } : { defs: ownDefs(ctx, id), holder: id }
}

/** A node's properties with a definition, in the order its Properties list them, those it hides left out. */
function ownDefs(ctx: Ctx, node: string): string[] {
  return getBlockProperties(ctx, node).flatMap((p) => (p.hidden !== true && p.propertyId !== null ? [p.propertyId] : []))
}

/** The properties of the tags binding `def`, each tag's in binding order. */
function tagsBinding(ctx: Ctx, def: string): string[] {
  const tags = statement(ctx.db, `SELECT tag FROM (${BINDING_TAGS}) ORDER BY tag`, { pluck: true }).all({ def }) as string[]
  return [...new Set(tags.flatMap((tag) => effectiveFieldIds(ctx.db, tag)))]
}

function rowIds(ctx: Ctx, parent: string): string[] {
  return statement(ctx.db, ROWS_FIRST, { pluck: true }).all(parent) as string[]
}

/** The rows above a node's first place, nearest first. */
function rowsAbove(ctx: Ctx, node: string): string[] {
  const place = firstPlace(ctx.db, node)
  if (place === null) return []
  return statement(ctx.db, ROWS_ABOVE, { pluck: true }).all(place.parent, place.position, place.position, place.rowid) as string[]
}

/** The properties the rows have, their tags' and their own, the one most rows have first, then as the first row lists them. */
function commonDefs(ctx: Ctx, rows: readonly string[]): string[] {
  if (rows.length === 0) return []
  const json = JSON.stringify(rows)
  const byRow = new Map<string, Set<string>>()
  const add = (row: string, def: string) => {
    let defs = byRow.get(row)
    if (defs === undefined) byRow.set(row, (defs = new Set()))
    defs.add(def)
  }
  // Each tag's fields read once: the lineage's cache asks the index whether it is current at every read.
  const fields = new Map<string, readonly string[]>()
  for (const [row, tag] of statement(ctx.db, ROWS_TAGS, { raw: true }).all(json) as Array<[string, string]>) {
    let defs = fields.get(tag)
    if (defs === undefined) fields.set(tag, (defs = effectiveFieldIds(ctx.db, tag)))
    for (const def of defs) add(row, def)
  }
  for (const [row, def] of statement(ctx.db, ROWS_DEFS, { raw: true }).all(json) as Array<[string, string]>) add(row, def)
  const counts = new Map<string, number>()
  for (const row of rows) for (const def of byRow.get(row) ?? []) counts.set(def, (counts.get(def) ?? 0) + 1)
  return [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
}

/** The named definitions still live, in the order named. */
function namedDefs(ctx: Ctx, ids: readonly string[]): Def[] {
  if (ids.length === 0) return []
  const rows = statement(ctx.db, DEFS_NAMED, { raw: true }).all(JSON.stringify(ids)) as Array<[string, string, PrimitiveType]>
  const byId = new Map(rows.map(([id, name, type]) => [id, { id, name, type }]))
  return ids.flatMap((id) => {
    const def = byId.get(id)
    return def === undefined ? [] : [def]
  })
}

function allDefs(ctx: Ctx): Def[] {
  return (statement(ctx.db, DEFS_ALL, { raw: true }).all() as Array<[string, string, PrimitiveType]>).map(([id, name, type]) => ({ id, name, type }))
}
