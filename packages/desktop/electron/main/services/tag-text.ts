// A tag's Text (backlog #31, docs/plans/built-text.md D1): Typed, where each
// row's text is the text you type, or Formula, where the tag's formula builds
// the text of every row it tags. The switch is `:TEXT_BY: formula` in the
// tag's drawer and a row of `tag_text_formulas` in the index; the formula is
// the tag's first live child of kind `formula` (`firstFormulaChild`), as a
// property set by a formula keeps its own (FX4, ./field-formula.ts).
//
// Choosing Formula writes the key and, when the tag has no formula row, one
// holding `=THIS`, last under the tag: THIS is each row's typed text, so no
// row changes until the formula grows (answer 2: no text is lost). Choosing
// Typed takes the key off and keeps the formula row, hidden; choosing
// Formula again finds it as it was. The builds follow from the log the
// switch's triggers fill (`builds_owed`, ./built-settle.ts).

import { FORMULA_KIND, type BlockWithPlacement, type TagTextBy } from '@aleph/shared'
import { AppError, nowMs, type Ctx } from './context.js'
import { writeDefinitionRow } from './definition-rows.js'
import { firstFormulaChild } from './field-formula.js'
import { assertTag } from './tag-marks.js'
import { statement } from '../db/statements.js'

/** A new text formula's text: each row's typed text, so no row changes. */
const TYPED_ALONE = '=THIS'

/** What a tag's Text may be, checked at the IPC's edge, where any value can arrive. */
const TEXT_BYS: readonly unknown[] = ['typed', 'formula'] satisfies TagTextBy[]

/** What builds the text of the rows `tagId` tags: the text you type, or its formula. */
export function getTagTextBy(ctx: Ctx, tagId: string): TagTextBy {
  const on = statement(ctx.db, 'SELECT EXISTS (SELECT 1 FROM tag_text_formulas WHERE tag_id = ?)', { pluck: true }).get(tagId) as number
  return on === 1 ? 'formula' : 'typed'
}

/**
 * Set what builds the text of the rows `tagId` tags. Formula writes `=THIS`
 * last under the tag when it has no formula row, and returns that row for the
 * caret to go to; null otherwise.
 */
export function setTagTextBy(ctx: Ctx, tagId: string, by: TagTextBy): BlockWithPlacement | null {
  if (!TEXT_BYS.includes(by)) throw AppError.invalidInput(`not a tag's Text: ${JSON.stringify(by)}`)
  assertTag(ctx, tagId)
  if (getTagTextBy(ctx, tagId) === by) return null
  return ctx.db.transaction(() => {
    if (by === 'formula') statement(ctx.db, 'INSERT OR IGNORE INTO tag_text_formulas (tag_id) VALUES (?)').run(tagId)
    else statement(ctx.db, 'DELETE FROM tag_text_formulas WHERE tag_id = ?').run(tagId)
    // The tag's drawer gains or loses the key: your own edit of the tag.
    statement(ctx.db, 'UPDATE blocks SET updated_at = ? WHERE id = ?').run(nowMs(), tagId)
    const made = by === 'formula' && firstFormulaChild(ctx.db, tagId) === null ? writeDefinitionRow(ctx, tagId, TYPED_ALONE, FORMULA_KIND) : null
    ctx.requestOrgSync()
    return made
  })()
}

/**
 * Turn building on again for a row an edit outside Aleph stopped (D6, case
 * 4): "Build text from #meeting" on its menu. The row's line takes building
 * back, and the drain builds it from its kept typed text. Off, which only
 * that entry's undo asks for, stops it again with `text` as its own, the
 * text the edit outside Aleph gave it. Your own edit of the row: its
 * `:TEXT_BY: typed` comes or goes, so `updated_at` moves.
 */
export function setRowBuilding(ctx: Ctx, blockId: string, on: boolean, text: string | null): void {
  ctx.db.transaction(() => {
    const changed = statement(ctx.db, 'UPDATE built_rows SET stopped = ? WHERE block_id = ? AND stopped = ?').run(on ? 0 : 1, blockId, on ? 1 : 0)
    if (changed.changes === 0) throw AppError.invalidInput(`no row to ${on ? 'build again' : 'stop'}: ${blockId}`)
    if (!on && text !== null) statement(ctx.db, 'UPDATE blocks SET content = ? WHERE id = ?').run(text, blockId)
    statement(ctx.db, 'UPDATE blocks SET updated_at = ? WHERE id = ?').run(nowMs(), blockId)
    ctx.requestOrgSync()
  })()
}
