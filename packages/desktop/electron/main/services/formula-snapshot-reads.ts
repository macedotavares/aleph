// What the phone's snapshot reads of the formulas' keeper (FX2,
// docs/plans/fx2-formula-rows.md 2.10; FX4,
// docs/plans/fx4-formulas-in-fields.md 2.16 and step 11).
//
// A formula row's result goes in as it shows at rest (`snapshotFormula`).
//
// A property set by a formula goes in for every node that has it. Those nodes
// are the carriers of the tags that bind the property, and the keeper reads a
// property across a tag's carriers as a column (2.13,
// `formula-field-columns.ts`): the stored properties its formula links as
// typed arrays, read on the search thread past 5,000 rows, and the formula
// worked out a row at a time over them, in 8 ms slices. The snapshot reads
// those columns (`readAcross`). The lists it read stay kept until its next
// read names others, so a change set makes stale only the rows it names, the
// next snapshot works those out alone, and a node costs one read of an array.
// A node no such column holds a value of (it holds a row of the property and
// carries no tag binding it, or its row waits on a read) is the caller's to
// work out alone.

import { formulaRowShown, type FormulaOptions, type FormulaResult, type FormulaValue, type SnapshotFormula } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { CELL_NUMBER, CELL_VALUE } from './formula-cells.js'
import { ASK, type FieldColumn, type KeptList } from './formula-columns.js'
import { lowerBound } from './formula-tag-lists.js'
import type { Ctx, FieldsAcross } from './context.js'

/** A formula's result as the snapshot carries it (2.10): its name, and its value as it shows at rest, or its error's token and words. */
export function snapshotFormula(content: string, value: FormulaResult, options: FormulaOptions): SnapshotFormula {
  const { name, shown } = formulaRowShown(content, value, options)
  const out: SnapshotFormula = name === null ? {} : { name }
  if (shown.error !== undefined) out.error = { token: shown.error.code, words: shown.error.words }
  else out.value = shown.text
  return out
}

/**
 * The live tags that bind `@def` themselves, none of them below another that
 * does: the carriers of each, with those of the tags below it, are the nodes
 * that have the property by a tag (2.2), each in one list. Read from the
 * property's bindings and the kept lineage (migration v52): each binding's
 * tag by its own row there, and the bindings of the tags above it. It costs
 * the tags that bind the property, whatever the workspace has.
 */
export const BINDERS =
  'SELECT k.tag_id FROM tag_properties tp JOIN tag_lineage k ON k.tag = tp.tag AND k.depth = 0 WHERE tp.property_id = @def ' +
  'AND NOT EXISTS (SELECT 1 FROM tag_lineage tl JOIN tag_properties up ON up.tag = tl.ancestor AND up.property_id = @def ' +
  'WHERE tl.tag = k.tag AND tl.depth > 0) ORDER BY k.tag_id'

/** What the snapshot's read asks of the keeper (`FormulaKeeper`). */
export interface AcrossHost {
  /** `def`'s column across the carriers of `tag` worked out as far as it goes now; `out` while a read of the list or of a column of it, or the column's slices, are out. */
  columnAcross(ctx: Ctx, tag: string, def: string): { list: KeptList; out: boolean }
  /** The lists kept whoever reads them, until the next call names others. */
  holdLists(nodes: ReadonlySet<string>): void
  /** Settles when a read or a task that is out lands; null with none out. */
  next(): Promise<void> | null
  /** The list of a node's rows as the keeper keeps it now. */
  keptList(node: string): KeptList | undefined
}

const EMPTY: FormulaValue = { kind: 'empty' }

/** A computed column's row as a value; undefined while it is stale. */
function rowValue(column: FieldColumn, i: number): FormulaValue | undefined {
  // A number is read from the column's arrays, with no cell made.
  if (column.kinds[i] === CELL_NUMBER) return { kind: 'number', value: column.nums[i] ?? 0 }
  const got = column.cellAt(i)
  if (got === null || got === ASK) return undefined
  return got.cell.kind === CELL_VALUE ? got.cell.value : EMPTY
}

/** `out` filled with the value of each node of `rowids` that `list` holds a row of and `out` has none for yet. */
function fillFrom(list: KeptList, column: FieldColumn, rowids: ArrayLike<number>, out: Array<FormulaValue | undefined>): void {
  // A tag's carriers stand in their blocks' order: the node after one found is most often the next row, and any other is searched for.
  let i = -1
  for (let k = 0; k < rowids.length; k++) {
    if (out[k] !== undefined) continue
    const rowid = rowids[k] ?? 0
    i = list.rowids[i + 1] === rowid ? i + 1 : lowerBound(list.rowids, rowid)
    if (list.rowids[i] === rowid) out[k] = rowValue(column, i)
  }
}

/** Each node's value in the first of `lists` that holds its row, as the keeper keeps the lists and their columns now. */
function valuesAt(host: AcrossHost, lists: readonly KeptList[], def: string, rowids: ArrayLike<number>): Array<FormulaValue | undefined> {
  const out = new Array<FormulaValue | undefined>(rowids.length).fill(undefined)
  for (const list of lists) {
    // A change set since the read may have let the list or its column go, or made a row stale: none of those is read.
    const column = list.state === 'ready' && host.keptList(list.node) === list ? list.columns.get(def) : undefined
    if (column?.computed === true) fillFrom(list, column, rowids, out)
  }
  return out
}

/** `def`'s column across the carriers of `tag`, once nothing of it is out; null when `stop` says the run is over. */
async function landed(host: AcrossHost, ctx: Ctx, tag: string, def: string, stop: () => boolean): Promise<KeptList | null> {
  for (;;) {
    const { list, out } = host.columnAcross(ctx, tag, def)
    const landing = out ? host.next() : null
    if (landing === null) return list
    await landing
    if (stop() || !ctx.db.open) return null
  }
}

/**
 * The columns of `defs`, each a property set by a formula, across the
 * carriers of the tags that bind it: read and worked out where they are not
 * yet, the lists of this call held in place of the last call's. It waits for
 * the reads on the thread and the slices; null when `stop` says the run is
 * over. What it gives reads the columns as they stand at each read, so it
 * serves until the keeper lets the lists go.
 */
export async function readAcross(host: AcrossHost, ctx: Ctx, defs: readonly string[], stop: () => boolean): Promise<FieldsAcross | null> {
  const tagsOf = new Map(defs.map((def) => [def, statement(ctx.db, BINDERS, { pluck: true }).all({ def }) as string[]]))
  host.holdLists(new Set([...tagsOf.values()].flat()))
  const lists = new Map<string, KeptList[]>()
  for (const [def, tags] of tagsOf) {
    const held: KeptList[] = []
    for (const tag of tags) {
      const list = await landed(host, ctx, tag, def, stop)
      if (list === null) return null
      held.push(list)
    }
    lists.set(def, held)
  }
  return { at: (def, rowids) => valuesAt(host, lists.get(def) ?? [], def, rowids) }
}
