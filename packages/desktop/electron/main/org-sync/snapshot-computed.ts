// The snapshot's properties set by a formula (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.16 and step 11): each node that has
// one carries its value as a field whose one value is the text the Mac shows
// at rest, or an error's token.
//
// The build (on the snapshot's thread) lists the nodes that have each
// property and keeps their ids; the main process is asked by their blocks'
// rowids alone. It reads the values from the keeper's columns of the
// property across the tags that bind it (`formula-snapshot-reads.ts`), a node
// an array's read, in 8 ms slices, and works out alone the nodes no column
// holds. The values go back as one column a property, a text a node: no
// object a node crosses to the thread, whose message at 100,000 nodes held
// the main process 40 ms. The write puts them in the nodes' fields. A value
// still being worked out, or empty, is left out, as a formula row still
// pending is written without its result.
//
// With no keeper, as in a past version, no node carries one. A workspace
// past the snapshot's limit builds no snapshot, so the main process works
// none out.

import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, formulaShown, type FormulaResult, type GraphSnapshot } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx, FieldsAcross } from '../services/context.js'

/** A property set by a formula, and the snapshot's nodes that have it: each one's id, which the build keeps, and its block's rowid, which names it to the keeper. */
export interface ComputedField {
  def: string
  holders: string[]
  rowids: Float64Array
}

/** What the main process is asked: a property, and the nodes by their blocks' rowids. */
export type ComputedAsk = Pick<ComputedField, 'def' | 'rowids'>

/** A property's values as the Mac shows them, for the nodes asked, each in its place; empty for a node with none. */
export interface ComputedColumn extends ComputedAsk {
  texts: string[]
}

/** The values worked out by the main process: a column a property. */
export type ComputedValues = readonly ComputedColumn[]

// A live definition set by a formula, with a formula row, and each of the
// nodes that have it: carrying such a tag, or holding a row of it (2.2).
const HOLDERS =
  `WITH d(def) AS (SELECT pd.id FROM property_definitions pd WHERE pd.set_by = 'formula' ` +
  'AND pd.id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM placements p JOIN blocks f ON f.id = p.block_id ' +
  `WHERE p.parent_id = pd.id AND f.kind = '${FORMULA_KIND}' AND f.id NOT IN (SELECT block_id FROM trash))), ` +
  'dt(def, tag) AS (SELECT property_id, tag FROM effective_tag_properties WHERE property_id IN (SELECT def FROM d) ' +
  'UNION SELECT property_id, tag FROM tag_properties WHERE property_id IN (SELECT def FROM d)), ' +
  // Each way a node has it, as the index holds them: no sort here, and a node met twice (two tags binding it, a tag and a row) is taken once below.
  'h(def, id) AS (SELECT dt.def, bt.block_id FROM dt JOIN block_tags bt ON bt.tag = dt.tag ' +
  'UNION ALL SELECT property_id, block_id FROM block_properties WHERE property_id IN (SELECT def FROM d)) ' +
  'SELECT h.def, h.id, b.rowid FROM h JOIN blocks b ON b.id = h.id'

/** The properties set by a formula that the snapshot's nodes have, each with those nodes, in one statement; the properties by their ids. */
export function computedFieldsOf(db: Database, snapshot: GraphSnapshot): ComputedField[] {
  const byDef = new Map<string, { holders: string[]; rowids: number[]; seen: Set<number> }>()
  for (const [def, holder, rowid] of db.prepare(HOLDERS).raw().all() as Array<[string, string, number]>) {
    if (!Object.hasOwn(snapshot.nodes, holder)) continue
    let at = byDef.get(def)
    if (at === undefined) byDef.set(def, (at = { holders: [], rowids: [], seen: new Set() }))
    if (at.seen.has(rowid)) continue
    at.seen.add(rowid)
    at.holders.push(holder)
    at.rowids.push(rowid)
  }
  return [...byDef].map(([def, at]) => ({ def, holders: at.holders, rowids: Float64Array.from(at.rowids) })).sort((a, b) => (a.def < b.def ? -1 : 1))
}

/** What the main process is asked of the build's fields: their nodes' ids stay with the build. */
export function computedAsks(fields: readonly ComputedField[]): ComputedAsk[] {
  return fields.map(({ def, rowids }) => ({ def, rowids }))
}

const SLICE_MS = 8
/** The nodes read between two looks at the clock, and the nodes no column holds worked out in one call, their slots read in one statement. */
const BATCH = 256
/** How long a write with no time to wait works nodes out alone (`valuesNow`); those left carry no value until the next run's snapshot. */
const NOW_MS = 250
/** The next turn of the main process's loop, after what waits for it. */
export const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

const BLOCKS_OF = 'SELECT r.key, b.id FROM json_each(?) r JOIN blocks b ON b.rowid = r.value'

/**
 * The main process's reads for the snapshot's properties set by a formula.
 * The keeper holds the columns of the last read's properties from one
 * snapshot to the next, kept current by the change sets, and the reader the
 * read gave is kept here: a write with no time to wait (a quit, a switch)
 * reads the columns as they stand.
 */
export class ComputedReads {
  private across: FieldsAcross | null = null

  /**
   * The values of `asks` for their nodes: read from the keeper's columns,
   * which it reads and works out first where they are not yet; a node no
   * column holds worked out alone, keeping nothing. In 8 ms slices; none
   * with no keeper. Null when `stop` says the run is over.
   */
  async values(ctx: Ctx, asks: readonly ComputedAsk[], stop: () => boolean = () => false): Promise<ComputedValues | null> {
    const formulas = ctx.formulas
    if (formulas === undefined) return []
    const across = await formulas.fieldsAcross(
      ctx,
      asks.map((ask) => ask.def),
      stop,
    )
    if (across === null) return null
    this.across = across
    // No property set by a formula: nothing landed and nothing is read, so the run goes on in this turn.
    if (asks.length === 0) return []
    // A column that landed did so in this turn of the loop, after a slice of its own: the reads start in the next.
    await nextTurn()
    if (stop() || !ctx.db.open) return null
    let start = performance.now()
    /** Whether the run goes on, after a turn of the loop once a slice has run its time. */
    const turn = async (): Promise<boolean> => {
      if (performance.now() - start <= SLICE_MS) return true
      await nextTurn()
      start = performance.now()
      return !stop() && ctx.db.open
    }
    const out: ComputedColumn[] = []
    for (const ask of asks) {
      const column = await readAsk(ctx, across, ask, turn)
      if (column === null) return null
      out.push(column)
    }
    return stop() ? null : out
  }

  /**
   * The values of `asks` with no waiting: the columns the last `values`
   * left the keeper holding, as they stand now, and the nodes they hold no
   * value of worked out alone for a quarter second at most. None before a
   * first `values`.
   */
  valuesNow(ctx: Ctx, asks: readonly ComputedAsk[]): ComputedValues {
    const across = this.across
    if (across === null || ctx.formulas === undefined) return []
    const until = performance.now() + NOW_MS
    return asks.map((ask) => {
      const column = { ...ask, texts: new Array<string>(ask.rowids.length).fill('') }
      const alone = readColumn(ctx, across, column, 0, ask.rowids.length)
      for (let i = 0; i < alone.length && performance.now() < until; i += BATCH) workAlone(ctx, column, alone.slice(i, i + BATCH))
      return column
    })
  }

  /** No snapshot reads the keeper's columns any more (a workspace past the snapshot's limit): those held are let go. */
  async letGo(ctx: Ctx): Promise<void> {
    this.across = null
    await ctx.formulas?.fieldsAcross(ctx, [], () => false)
  }
}

/** One ask's column, read a batch at a time with `turn` asked before each; null when `turn` says the run is over. */
async function readAsk(ctx: Ctx, across: FieldsAcross, ask: ComputedAsk, turn: () => Promise<boolean>): Promise<ComputedColumn | null> {
  const column = { ...ask, texts: new Array<string>(ask.rowids.length).fill('') }
  let alone: number[] = []
  for (let i = 0; i < ask.rowids.length; i += BATCH) {
    if (!(await turn())) return null
    // Read after the turn: a change set taken in it may have made rows stale, and those are worked out alone.
    alone = alone.concat(readColumn(ctx, across, column, i, i + BATCH))
    if (alone.length < BATCH) continue
    workAlone(ctx, column, alone)
    alone = []
  }
  if (alone.length > 0) {
    if (!(await turn())) return null
    workAlone(ctx, column, alone)
  }
  return column
}

/** A value as the snapshot carries it: the text the Mac shows at rest, an error's token; empty for an empty one. */
function textOf(ctx: Ctx, value: FormulaResult): string {
  return formulaShown(value, { decimalMark: ctx.formulas?.decimalMark() ?? '.' }).text
}

/** The column's rows from `from` up to `to` read from the keeper's columns into its texts; the rows no column holds a value of. */
function readColumn(ctx: Ctx, across: FieldsAcross, column: ComputedColumn, from: number, to: number): number[] {
  const alone: number[] = []
  const values = across.at(column.def, column.rowids.subarray(from, to))
  for (let k = 0; k < values.length; k++) {
    const value = values[k]
    if (value === undefined) alone.push(from + k)
    else column.texts[from + k] = textOf(ctx, value)
  }
  return alone
}

/** The column's rows `alone` worked out a node at a time, their blocks found and their slots read in one statement each. */
function workAlone(ctx: Ctx, column: ComputedColumn, alone: readonly number[]): void {
  const rowids = alone.map((i) => column.rowids[i] ?? 0)
  const found = statement(ctx.db, BLOCKS_OF, { raw: true }).all(JSON.stringify(rowids)) as Array<[number, string]>
  const values = ctx.formulas?.fieldsNow(
    ctx,
    found.map(([, id]) => id),
    [column.def],
  )
  found.forEach(([k], j) => {
    const kept = values?.[j]?.[0]
    // One still worked out carries no value.
    if (kept !== undefined && !('pending' in kept)) column.texts[alone[k] ?? 0] = textOf(ctx, kept.value)
  })
}

/** The node of `field` a column's row `i` stands for: the values of this build's ask stand in its nodes' places, and those of an older one are found by their rowids. */
function holderFinder(field: ComputedField): (i: number, rowid: number) => string | undefined {
  let byRowid: Map<number, string> | null = null
  return (i, rowid) => {
    if (field.rowids[i] === rowid) return field.holders[i]
    byRowid ??= new Map(field.holders.map((holder, k) => [field.rowids[k] ?? 0, holder]))
    return byRowid.get(rowid)
  }
}

/** `snapshot` with each node of `fields` that `values` hold a value of carrying it among its fields, after its own. */
export function withComputed(snapshot: GraphSnapshot, fields: readonly ComputedField[], values: ComputedValues): GraphSnapshot {
  for (const column of values) {
    const field = fields.find((f) => f.def === column.def)
    if (field === undefined) continue
    const holderOf = holderFinder(field)
    for (let i = 0; i < column.texts.length; i++) {
      const text = column.texts[i] ?? ''
      if (text === '') continue
      const id = holderOf(i, column.rowids[i] ?? 0)
      const node = id !== undefined && Object.hasOwn(snapshot.nodes, id) ? snapshot.nodes[id] : undefined
      if (node !== undefined) node.fields = [...(node.fields ?? []), { field: column.def, values: [text] }]
    }
  }
  return snapshot
}
