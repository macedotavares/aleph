// A text an app writes through a connection, read as the window reads it
// typed (backlog #2282): a write through a connection is the person's own
// hand (CLAUDE.md rule 11), so `=SUM(ABOVE)` makes a formula of its row as
// typing it does. The text's rule and the rows that take it are the window's
// own (`typedWhole`, `equalsMakesFormula`, `nameMakesFormula`), and the row's
// kind and its text land as one write, as the gesture's do. Other callers of
// the workspace's ops (the backlog script, a kept page, a phone's capture)
// write text as text: nothing here runs unless the caller asks for it.

import {
  ANCHOR_BLOCK_IDS,
  equalsMakesFormula,
  FORMULA_KIND,
  nameMakesFormula,
  splitFormula,
  takesFormula,
  TAGS_BLOCK_ID,
  typedWhole,
  type Block,
  type BlockKind,
  type PropertyDefinition,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import { updateBlock } from './block-edits.js'
import { isCalendarBlock } from './calendar-blocks.js'
import type { Ctx } from './context.js'
import { setBlockKind } from './search.js'

/** Where a row stands, as the window's rule asks it. */
interface Standing {
  kind: BlockKind | null
  task: string | null
  placed: number
  tag: number
  definition: number
  underDefinition: number
}

const STANDING = `SELECT b.kind, b.task_state AS task,
  EXISTS(SELECT 1 FROM placements WHERE block_id = b.id) AS placed,
  EXISTS(SELECT 1 FROM placements WHERE block_id = b.id AND parent_id = '${TAGS_BLOCK_ID}') AS tag,
  EXISTS(SELECT 1 FROM property_definitions WHERE id = b.id) AS definition,
  EXISTS(SELECT 1 FROM placements p JOIN property_definitions d ON d.id = p.parent_id WHERE p.block_id = b.id) AS underDefinition
  FROM blocks b WHERE b.id = ?`

/**
 * The kind a node has once `text` is written in it as if typed: a plain node
 * takes a formula's where typing the text would make it one; a formula given
 * a text with no `=` is plain again, unless it is a property's own, which
 * stays a formula whatever its text. Any other node keeps the kind it has.
 */
export function kindOfTyped(ctx: Ctx, id: string, text: string): BlockKind | null {
  const row = statement(ctx.db, STANDING).get(id) as Standing | undefined
  if (row === undefined) return null
  const underDefinition = row.underDefinition === 1
  if (row.kind === FORMULA_KIND) return underDefinition || splitFormula(text) !== null ? FORMULA_KIND : null
  const typed = row.kind === null ? typedWhole(text) : null
  if (typed === null) return row.kind
  const plainTreeRow = row.placed === 1 && row.tag === 0 && row.definition === 0 && !ANCHOR_BLOCK_IDS.has(id) && !isCalendarBlock(ctx.db, id)
  const where = { plainTreeRow, underDefinition, isTask: row.task !== null }
  const makes = typed.name === null ? equalsMakesFormula({ ...where, formulaValue: false, kind: null }) : nameMakesFormula(where)
  return makes ? FORMULA_KIND : null
}

/**
 * A row's text written with its kind, as one write: the kind first, so the
 * text is stored as that kind stores it, and the row's labels follow once,
 * from the name under the kind it had (#1730). `kind.after` the same as
 * `kind.before` writes the text alone.
 */
export function writeTextOfKind(
  ctx: Ctx,
  row: { id: string; text: string; type: string | null; kind: { before: string | null; after: string | null } },
  options: Omit<NonNullable<Parameters<typeof updateBlock>[4]>, 'kindBefore'> = {},
): Block {
  const { id, text, type, kind } = row
  if (kind.after !== kind.before) setBlockKind(ctx, id, kind.after, { labels: 'keep' })
  return updateBlock(ctx, id, text, type, { ...options, kindBefore: kind.before })
}

/** A node just made with `text`, its tags and its checkbox on it, made a formula where typing its text would make it one; whether it was. */
export function formulaFromText(ctx: Ctx, id: string, text: string): boolean {
  if (kindOfTyped(ctx, id, text) !== FORMULA_KIND) return false
  writeTextOfKind(ctx, { id, text, type: null, kind: { before: null, after: FORMULA_KIND } })
  return true
}

/** A property's value just made with `text`, in the block `id`, made a formula where `=` typed first in its cell makes it one: never by a name before the `=`. */
export function formulaFromValue(ctx: Ctx, id: string, text: string, def: Pick<PropertyDefinition, 'type' | 'valuesMode'>): void {
  const typed = typedWhole(text)
  if (typed?.name !== null || !takesFormula(def.type, def.valuesMode)) return
  writeTextOfKind(ctx, { id, text, type: null, kind: { before: null, after: FORMULA_KIND } })
}
