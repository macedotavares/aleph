// A formula in a row of a shared node that reads a node this workspace
// doesn't hold: another member's private node, whose mention shows grey here
// (docs/plans/shared-node.md, D4, SN3 step 3). A link to a node gone reads as
// one in the Trash, which only the member who has the node could look into.

import { FORMULA_ERRORS, type FormulaResult } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { sharedNodeOf } from '../db/shared-rows.js'

/**
 * `value`, the result of a formula of row `self` that read `nodes`: a link
 * that found nothing says the node isn't shared, and in which shared node,
 * where the row is in one and the index holds no row of a node it read. Any
 * other result comes back as it is, having asked nothing.
 */
export function sayUnshared(db: Database, self: string, value: FormulaResult, nodes: Iterable<string>): FormulaResult {
  if (value.kind !== 'error' || value.why !== 'trashed') return value
  const node = sharedNodeOf(db, self)
  if (node === null) return value
  const missing = statement(db, 'SELECT EXISTS(SELECT 1 FROM json_each(?) WHERE value NOT IN (SELECT id FROM blocks))', { pluck: true })
  return missing.get(JSON.stringify([...nodes])) === 1 ? { ...FORMULA_ERRORS.notShared, node } : value
}
