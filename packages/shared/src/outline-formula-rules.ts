// What a formula row changes in the row gestures (FX2, docs/plans/fx2-formula-rows.md,
// 2.5): Enter leaves it whole, a merge never joins text to it, and a text op
// can carry its kind. Pure, and imported by `outline-edits.ts`, so it imports
// nothing from it; the gestures that make a formula (`outline-formula.ts`)
// import `outline-edits.ts`.

import { contentKind } from './content-kind.js'
import { FORMULA_KIND, type Block, type BlockKind, type BlockWithPlacement, type ContentKind } from './types/block.js'
import type { TextOp } from './types/outline-edit.js'

/** What a split's text rules read of it (`Split` in `outline-edits.ts`, which this file may not import). */
interface SplitText {
  row: BlockWithPlacement
  where: 'above' | 'after' | 'first'
  head: string
  tail: string
  before: string
}

/** The rows of a merge (`Merge` in `outline-edits.ts`). */
interface MergeRows {
  into: BlockWithPlacement
  away: BlockWithPlacement
}

/** Whether Enter's split takes the row's kind: a plain row, or a formula, which stays whole. */
export function splitsKind(row: BlockWithPlacement): boolean {
  const kind = row.block.kind ?? null
  return kind === null || kind === FORMULA_KIND
}

/** The text a split's new row takes: none above, and none from a formula, which cut in two is two broken formulas. */
export function splitContent(s: SplitText): string {
  return s.where === 'above' || s.row.block.kind === FORMULA_KIND ? '' : s.tail
}

/** The text a split's row keeps: a formula keeps all of it. */
export function keptText(s: SplitText): string {
  if (s.row.block.kind === FORMULA_KIND) return s.before
  return s.where === 'above' ? s.tail : s.head
}

/**
 * A formula joined to a text is a broken formula: a merge into a formula, or
 * of one away, rings and changes nothing, unless the leaving row is empty
 * (which goes as any empty row does, the main process's way). Empty by the
 * text the merge joins, the editor's, which its list's row may lag.
 */
export function formulaMergeRefused(m: MergeRows, awayEmpty: boolean): boolean {
  if (m.into.block.kind !== FORMULA_KIND && m.away.block.kind !== FORMULA_KIND) return false
  return !awayEmpty
}

/** A row's kind and content kind once a text op lands: the op's `rowKind` rides with its text. */
export function landedKind(op: TextOp, was: Block['kind']): { kind: BlockKind | null; type: ContentKind | null } {
  const kind = op.rowKind === undefined ? (was ?? null) : op.rowKind.after
  return { kind, type: contentKind(op.content, kind) }
}
