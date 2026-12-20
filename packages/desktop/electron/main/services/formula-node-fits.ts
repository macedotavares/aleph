// The nodes the formula picker asks about, as its fit rule reads them (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.3; the keeper is `formula-kept.ts`,
// which hands this its cells and its values).

import type { FormulaFitNode, KeptFormula } from '@aleph/shared'
import type { Ctx } from './context.js'
import { CELL_LINK, cellKind, type Cell } from './formula-cells.js'
import type { KeeperReads } from './formula-evaluating.js'
import type { Readers } from './formula-readers.js'
import { readCells, readNodes } from './formula-world.js'

/** A node as the formula picker reads it (FX3 2.3): what the fit rule reads, and its value as a link yields it. */
export interface NodeFit {
  readonly fit: FormulaFitNode
  readonly value: KeptFormula
}

/** What the read asks of the keeper: which nodes are formulas, its decimal mark, the cells it holds of the nodes read by link with who reads them, and its values. */
export interface NodeFitsHost {
  readonly keeper: Pick<KeeperReads, 'isFormula' | 'decimalMark'>
  readonly direct: Map<string, Cell | null>
  readonly byValue: Pick<Readers, 'has'>
  /** Each id's value as a link to it yields it. */
  valuesOf(ctx: Ctx, ids: readonly string[]): Record<string, KeptFormula>
}

/**
 * Each node as the formula picker reads it (FX3 2.3): its cell, its kind
 * and its count of rows in one statement, and the targets of the rows that
 * are one link in one more; each one's value, the cells held for the call
 * alone. Null for a node gone. `values: false` reads no target and works
 * out no value.
 */
export function nodeFits(host: NodeFitsHost, ctx: Ctx, ids: readonly string[], { values = true }: { values?: boolean } = {}): Map<string, NodeFit | null> {
  const mark = host.keeper.decimalMark()
  const read = readNodes(ctx.db, ids, mark)
  let worked: Record<string, KeptFormula> = {}
  if (values) {
    const added: string[] = []
    const hold = (id: string, cell: Cell | null) => {
      if (host.keeper.isFormula(id) || host.direct.has(id)) return
      host.direct.set(id, cell)
      added.push(id)
    }
    for (const [id, node] of read) hold(id, node?.cell ?? null)
    const targets = new Set([...read.values()].flatMap((node) => (node?.cell.kind === CELL_LINK ? [node.cell.target] : [])))
    for (const [id, got] of readCells(
      ctx.db,
      [...targets].filter((t) => !host.keeper.isFormula(t) && !host.direct.has(t)),
      mark,
    ))
      hold(id, got?.cell ?? null)
    worked = host.valuesOf(ctx, ids)
    for (const id of added) if (!host.byValue.has(id)) host.direct.delete(id)
  }
  const out = new Map<string, NodeFit | null>()
  for (const id of ids) {
    const node = read.get(id) ?? null
    out.set(
      id,
      node === null ? null : { fit: { cell: cellKind(node.cell), rows: node.rows, search: node.kind === 'search' }, value: worked[id] ?? { pending: true } },
    )
  }
  return out
}
