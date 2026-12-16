// The nodes a window names by a label that holds a formula in a sentence
// (backlog #1641): a link's pill, the Graph's label. The window has the label
// and the node's id alone; this reads the node's text and its formulas'
// values, in one statement and one call to the keeper for every node asked,
// so it can draw each formula as its value (`lib/shown-text.ts`).

import { CODE_KIND, FORMULA_KIND, type SentenceText } from '@aleph/shared'
import type { Ctx } from './context.js'
import { statement } from '../db/statements.js'

const SENTENCES = `SELECT id, content FROM blocks WHERE id IN (SELECT value FROM json_each(?))
  AND instr(content, '{=') > 0 AND (kind IS NULL OR kind NOT IN (?, ?))`

/**
 * Each of `ids` whose text holds `{=` (a formula row and a code block aside,
 * whose braces are their own, FX5 2.7): its text and its formulas' values.
 * A node left out holds none, or is gone; with no keeper the values are none.
 */
export function readSentences(ctx: Ctx, ids: readonly string[]): Record<string, SentenceText> {
  const out: Record<string, SentenceText> = {}
  if (ids.length === 0) return out
  const rows = statement(ctx.db, SENTENCES, { raw: true }).all(JSON.stringify([...new Set(ids)]), FORMULA_KIND, CODE_KIND) as Array<[string, string]>
  if (rows.length === 0) return out
  const facts = ctx.formulas?.inlineFacts(
    ctx,
    rows.map(([id, content]) => ({ id, content })),
  )
  for (const [id, text] of rows) out[id] = { text, values: facts?.get(id) ?? {} }
  return out
}
