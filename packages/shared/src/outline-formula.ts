// The gestures that make a formula row and unmake it (FX2,
// docs/plans/fx2-formula-rows.md, 2.5): the row's text and its kind change as
// one write, one undo step.

import { type ConfigPlace, configRowOf, emptyRowText, type KeyEdit } from './outline-edits.js'
import { FORMULA_KIND, type BlockWithPlacement } from './types/block.js'
import type { TextOp } from './types/outline-edit.js'

/**
 * `=` typed alone on an empty plain row, at the key: the row becomes a
 * formula, its text `=` and its kind written as one op. Null when the row has
 * a kind, isn't empty, is a task, has no facts, or is a configuration row:
 * the gesture then goes the main process's way. Where it may be made (a row's
 * gesture, not a page's title, and no Properties value) is the caller's.
 */
export function formulaEdit(row: BlockWithPlacement, at: number, place?: ConfigPlace): KeyEdit | null {
  if ((row.block.kind ?? null) !== null || !emptyRowText(row.block.content) || row.block.task !== undefined) return null
  if (row.facts === undefined || row.view !== undefined) return null
  if (place !== undefined && configRowOf(row, place) !== null) return null
  const op: TextOp = { kind: 'text', blockId: row.block.id, content: '=', before: row.block.content, at, rowKind: { before: null, after: FORMULA_KIND } }
  return { edit: { ops: [op] }, lists: new Map() }
}

/** Backspace in a formula holding `=` alone, the caret after it: the plain empty row again. Null for any other row. */
export function unformulaEdit(row: BlockWithPlacement, at: number): KeyEdit | null {
  if (row.block.kind !== FORMULA_KIND || row.block.content !== '=' || row.facts === undefined) return null
  const op: TextOp = { kind: 'text', blockId: row.block.id, content: '', before: '=', at, rowKind: { before: FORMULA_KIND, after: null } }
  return { edit: { ops: [op] }, lists: new Map() }
}
