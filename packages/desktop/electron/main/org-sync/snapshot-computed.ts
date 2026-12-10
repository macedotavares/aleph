// The properties set by a formula in the phone's snapshot (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.16): the phone works out no
// formula, so each node of the snapshot that has such a property carries the
// value the Mac worked out for it, as a field whose one value is the text the
// Mac shows at rest, or an error's token. The build (on the snapshot's
// thread) lists the nodes that have each property; the main process's keeper
// works their values out in 8 ms slices, keeping nothing; the write puts them
// in the nodes' fields. A value still being worked out, or empty, is left
// out, as a formula row still pending is written without its result.

import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, formulaShown, type GraphSnapshot } from '@aleph/shared'
import type { Ctx } from '../services/context.js'

/** A property set by a formula, and the snapshot's nodes that have it. */
export interface ComputedField {
  def: string
  holders: string[]
}

/** Each node's fields worked out by a formula, by the node's id: `values` holds the one value as the Mac shows it. */
export type ComputedValues = ReadonlyMap<string, ReadonlyArray<{ field: string; values: string[] }>>

// The live definitions set by a formula that has its formula row, the tags
// binding each (through their lineage, as a node's read counts them), and the
// nodes that have it: carrying such a tag, or holding a row of it (2.2).
const HOLDERS =
  `WITH d(def) AS (SELECT pd.id FROM property_definitions pd WHERE pd.set_by = 'formula' ` +
  'AND pd.id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM placements p JOIN blocks f ON f.id = p.block_id ' +
  `WHERE p.parent_id = pd.id AND f.kind = '${FORMULA_KIND}' AND f.id NOT IN (SELECT block_id FROM trash))), ` +
  'dt(def, tag) AS (SELECT property_id, tag FROM effective_tag_properties WHERE property_id IN (SELECT def FROM d) ' +
  'UNION SELECT property_id, tag FROM tag_properties WHERE property_id IN (SELECT def FROM d)) ' +
  'SELECT dt.def, bt.block_id FROM dt JOIN block_tags bt ON bt.tag = dt.tag ' +
  'UNION SELECT property_id, block_id FROM block_properties WHERE property_id IN (SELECT def FROM d) ORDER BY 1, 2'

/** The properties set by a formula that the snapshot's nodes have, each with those nodes, in one statement. */
export function computedFieldsOf(db: Database, snapshot: GraphSnapshot): ComputedField[] {
  const out: ComputedField[] = []
  for (const [def, holder] of db.prepare(HOLDERS).raw().all() as Array<[string, string]>) {
    if (!Object.hasOwn(snapshot.nodes, holder)) continue
    const last = out[out.length - 1]
    if (last?.def === def) last.holders.push(holder)
    else out.push({ def, holders: [holder] })
  }
  return out
}

const SLICE_MS = 8
/** The nodes whose values one call of the keeper works out, their slots read in one statement. */
const BATCH = 256
const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

/**
 * The values of `fields` for their nodes, worked out by the keeper in 8 ms
 * slices, keeping nothing; none with no keeper. Null when `stop` says the
 * run is over.
 */
export async function computedValues(ctx: Ctx, fields: readonly ComputedField[], stop: () => boolean = () => false): Promise<ComputedValues | null> {
  const out = new Map<string, Array<{ field: string; values: string[] }>>()
  const formulas = ctx.formulas
  if (formulas === undefined) return out
  const options = { decimalMark: formulas.decimalMark() }
  let start = performance.now()
  for (const { def, holders } of fields) {
    for (let i = 0; i < holders.length; i += BATCH) {
      if (performance.now() - start > SLICE_MS) {
        await nextTurn()
        if (stop() || !ctx.db.open) return null
        start = performance.now()
      }
      const batch = holders.slice(i, i + BATCH)
      formulas.fieldsNow(ctx, def, batch).forEach((kept, j) => {
        const text = 'pending' in kept ? '' : formulaShown(kept.value, options).text
        const holder = batch[j]
        if (text === '' || holder === undefined) return
        const held = out.get(holder)
        if (held === undefined) out.set(holder, [{ field: def, values: [text] }])
        else held.push({ field: def, values: [text] })
      })
    }
  }
  return stop() ? null : out
}

/** `snapshot` with each node `values` names holding its fields worked out by a formula, after its own. */
export function withComputed(snapshot: GraphSnapshot, values: ComputedValues): GraphSnapshot {
  for (const [id, fields] of values) {
    const node = Object.hasOwn(snapshot.nodes, id) ? snapshot.nodes[id] : undefined
    if (node === undefined) continue
    node.fields = [...(node.fields ?? []), ...fields.map((f) => ({ field: f.field, values: [...f.values] }))]
  }
  return snapshot
}
