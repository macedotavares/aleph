// Formulas as an app reads them through the connection (FX2 2.11, FX4
// docs/plans/fx4-formulas-in-fields.md 2.16): a formula node's result, a
// property's value worked out by its formula, a value that is a formula, and a
// property's formula as text; and the formulas in a sentence (FX5
// docs/plans/fx5-formulas-in-a-sentence.md 2.18). A result reads as Aleph
// shows it at rest; an error as its token and words; a value still being
// worked out says so. The keeper answers them all; for a sentence it keeps
// the cells its read makes, as it does for a window. A formula whose value is
// a list reads as the list in words, and read_node on it gives its items (FX6
// docs/plans/fx6-nodes-and-lists.md D31).

import { CODE_KIND, FORMULA_KIND, formulaOptionsOfNumbers, formulaShown, formulaShownText, shownInlineBody, type KeptFormula } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { firstFormulaChild } from './field-formula.js'
import { fieldValueForConnection } from './formula-fields.js'
import { bodiesOf } from './formula-inline.js'
import { snapshotList } from './formula-snapshot-reads.js'
import { numbersFromIndex } from '../workspace-settings.js'
import { typedWhileBuilding } from './built-rows.js'
import { stripOrgLinks } from './org-links.js'

/**
 * Where a formula goes, for the guide and for add_nodes: an app that keeps
 * the guide from its model still shows it each tool's description. Asked for
 * a formula summing a node's child nodes, Claude Desktop put it at the end
 * of the day (backlog #2282).
 */
export const FORMULA_PLACE =
  'ABOVE covers the nodes before the formula under the same parent, and CHILDREN the formula’s own child nodes. So a formula that sums a node’s child nodes goes under that node, as its last child: the parent is that node, never the day or the node it sits under.'

/**
 * A formula node's result as an app reads it: its value as Aleph shows it, a
 * list in words; its error with the token and words Aleph shows; or that it
 * is still being worked out, as one just written is until the keeper hears
 * of it (backlog #2282). Nothing for any other node. With `textOf`, a
 * node's text as the app reads it, a formula whose value is a list gives its
 * items too (D31): the first 200, nodes by id and text, plain values as text,
 * and in `more` how many follow them. A row its tag builds gives its typed
 * text, beside the text the tag's formula builds (docs/plans/built-text.md).
 */
export function formulaOf(ctx: Ctx, block: { id: string; kind?: string | null }, textOf?: (node: string) => string): Record<string, unknown> {
  const { id } = block
  const keeper = ctx.formulas
  if (keeper?.isFormula(id) !== true) return keeper !== undefined && block.kind === FORMULA_KIND ? { calculating: true } : typedOf(ctx, id)
  const shown = keeper.snapshotOf([id]).get(id)
  if (shown === undefined) return { calculating: true }
  if (shown.error !== undefined) return { error: shown.error }
  const list = textOf === undefined ? null : snapshotList(keeper, ctx, id)
  if (textOf === undefined || list === null) return { value: shown.value }
  const items = list.of === 'nodes' ? list.ids.map((node) => ({ id: node, text: textOf(node) })) : list.items
  return { value: shown.value, items, ...(list.more > 0 ? { more: list.more } : {}) }
}

/**
 * `formulaOf` for a node in a listing. A slow formula that waits for a pause
 * in the writing (`formula-late.ts`) says it is still being worked out here,
 * where a read of its own page works it out: a listing of many would hold
 * the app while it worked each one out.
 */
export function formulaInList(ctx: Ctx, block: { id: string; kind?: string | null }): Record<string, unknown> {
  return ctx.formulas?.late.has(block.id) === true ? { calculating: true } : formulaOf(ctx, block)
}

/** A row its tag builds: the text typed in it, its links as their names, as read_node gives a node's text. */
function typedOf(ctx: Ctx, id: string): Record<string, unknown> {
  const typed = typedWhileBuilding(ctx.db, id)
  return typed === null ? {} : { typed: stripOrgLinks(typed) }
}

/**
 * The formulas in a node's text as read_node lists them (FX5 2.18), in the
 * text's order: each formula as Aleph shows it, at the workspace's marks,
 * with its value as text, its error, or that it is still being worked out.
 * None for a text that holds none, for a formula node or a code block, whose
 * braces are their own, or with no keeper.
 */
export function inlineFormulasOf(ctx: Ctx, block: { id: string; content: string; kind?: string | null }): Array<Record<string, unknown>> {
  const keeper = ctx.formulas
  if (keeper === undefined || !block.content.includes('{=') || block.kind === FORMULA_KIND || block.kind === CODE_KIND) return []
  const bodies = bodiesOf(block.content)
  if (bodies.length === 0) return []
  const worked = keeper.inlineSnapshotOf(ctx, [block.id]).get(block.id) ?? []
  const options = formulaOptionsOfNumbers(numbersFromIndex(ctx.db))
  return bodies.map((body, i) => {
    const { value, error } = worked[i]?.formula ?? {}
    const result = error !== undefined ? { error } : value !== undefined ? { value } : { calculating: true }
    return { formula: shownInlineBody(body, options), ...result }
  })
}

/** A value that is a formula, as read_node lists it among a property's values: its result as text, else its error or that it is being worked out; undefined for a value that is no formula. */
export function formulaValueForApp(ctx: Ctx, valueBlock: string): unknown {
  const kind = statement(ctx.db, 'SELECT kind FROM blocks WHERE id = ?', { pluck: true }).get(valueBlock) as string | null | undefined
  const read = formulaOf(ctx, { id: valueBlock, kind: kind ?? null })
  if (!('value' in read || 'error' in read || 'calculating' in read)) return undefined
  return 'value' in read ? read['value'] : read
}

/** A property set by a formula, on `holder`, as read_node lists its values: none when empty, else its value as text, its error, or that it is being worked out. */
export function computedForApp(ctx: Ctx, holder: string, def: string): unknown[] {
  const kept: KeptFormula | null = fieldValueForConnection(ctx, holder, def)
  if (kept === null) return []
  if ('pending' in kept) return [{ calculating: true }]
  const shown = formulaShown(kept.value, { decimalMark: ctx.formulas?.decimalMark() ?? '.' })
  if (shown.error !== undefined) return [{ error: { token: shown.error.code, words: shown.error.words } }]
  return shown.text === '' ? [] : [shown.text]
}

/** A property's formula as tags_and_properties names it, in the workspace's marks; null for a definition with none. */
export function propertyFormulaText(ctx: Ctx, def: string): string | null {
  const row = firstFormulaChild(ctx.db, def)
  if (row === null) return null
  const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row) as string | undefined
  return content === undefined ? null : formulaShownText(content, formulaOptionsOfNumbers(numbersFromIndex(ctx.db)))
}

/** set_property's and clear_property's refusal for a property set by a formula. */
export const setByFormulaWords = (property: string): string =>
  `${property} is set by a formula, so it can’t be written. The person changes its formula in Aleph.`
