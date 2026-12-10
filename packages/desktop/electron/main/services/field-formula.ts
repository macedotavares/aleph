// The formula of a property set by one (FX4, docs/plans/fx4-formulas-in-fields.md
// 2.3 and 2.5): the definition's first child of kind `formula`, which works
// out the property's value for every node that has it. It is a row under the
// definition, as the Options container and the Nodes search are, written in
// the file as a formula heading under the definition's.
//
// Choosing Set by · Formula writes one, holding `=`, last among the
// definition's children. Leaving Formula keeps it, hidden, and coming back
// finds it as it was. Only the first formula child is the property's; any
// other is an ordinary formula row.

import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, type BlockWithPlacement } from '@aleph/shared'
import type { Ctx } from './context.js'
import { writeDefinitionRow } from './definition-rows.js'
import { statement } from '../db/statements.js'

/** A new property formula's text: the `=` the picker opens after. */
const EMPTY_FORMULA = '='

/** The definition's formula: its first live child of kind `formula`, by position; null when it has none. */
export function firstFormulaChild(db: Database, defId: string): string | null {
  const id = statement(
    db,
    'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      `WHERE p.parent_id = ? AND b.kind = '${FORMULA_KIND}' AND b.id NOT IN (SELECT block_id FROM trash) ` +
      'ORDER BY p.position ASC LIMIT 1',
    { pluck: true },
  ).get(defId) as string | undefined
  return id ?? null
}

/**
 * The formula a property set by one works out, written as `=` last under its
 * definition for the user to type. Null when the definition has one already:
 * Formula was chosen before, and coming back finds it intact.
 */
export function createFieldFormula(ctx: Ctx, defId: string): BlockWithPlacement | null {
  if (firstFormulaChild(ctx.db, defId) !== null) return null
  return writeDefinitionRow(ctx, defId, EMPTY_FORMULA, FORMULA_KIND)
}
