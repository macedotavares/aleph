// Code blocks (C3, docs/plans/code-and-type.md).
//
// A code block's content is its code, as typed: no `[[id:…]]` in it is a
// link. So every scanner that reads links out of content leaves code blocks
// out (`NOT_CODE`), and nothing that rewrites links touches them. A code
// block goes by its first line with text wherever one line names it
// (`blockLabel`).

import { CODE_KIND, labelOf, now as clockNow } from '@aleph/shared'
import { flattenOrgLabel } from '@aleph/org'
import { statement } from '../db/statements.js'
import { AppError, type Ctx } from './context.js'

/** A SQL condition on `alias.kind`: the block is not a code block. */
export function notCode(alias: string): string {
  return `(${alias}.kind IS NULL OR ${alias}.kind != '${CODE_KIND}')`
}

/** The name a block goes by on one line: a link's label, a value's (`labelOf`: a code block's title, a formula's name). */
export function blockLabel(content: string, kind: string | null | undefined): string {
  return labelOf(content, kind, flattenOrgLabel)
}

/**
 * Set a code block's header: the language first, then whatever switches
 * and header arguments it keeps. Null names no language. A template copy
 * whose header still matches its source's follows it, as its text does.
 */
export function setCodeHeader(ctx: Ctx, blockId: string, header: string | null): void {
  const { db } = ctx
  const next = header !== null && header.trim() !== '' ? header.trim() : null
  const row = db.prepare('SELECT kind, code_header FROM blocks WHERE id = ?').get(blockId) as
    | { kind: string | null; code_header: string | null }
    | undefined
  if (row === undefined) throw AppError.notFound(blockId)
  if (row.kind !== CODE_KIND) throw AppError.invalidInput('Only a code block has a language.')
  if (row.code_header === next) return
  const now = clockNow()
  db.prepare('UPDATE blocks SET code_header = ?, updated_at = ? WHERE id = ?').run(next, now, blockId)
  db.prepare(
    'UPDATE blocks SET code_header = ?, updated_at = ? ' +
      `WHERE template_source_id = ? AND kind = '${CODE_KIND}' AND code_header IS ? ` +
      'AND content = (SELECT content FROM blocks WHERE id = ?) ' +
      'AND id NOT IN (SELECT block_id FROM trash)',
  ).run(next, now, blockId, row.code_header, blockId)
  ctx.requestOrgSync()
}

/**
 * Among `ids`, a language kept by a block that is no code block goes, as a
 * kind change takes it (`setBlockKind`). A merge can join one computer's kind
 * to another's language: a row made code in python on one as the other made
 * it a formula. The files write a language for a code block alone, so the
 * computer that writes them saved the formula without it, and a computer
 * joining from those files read it otherwise than the others (backlog #1848).
 */
export function settleCodeHeaders(db: Ctx['db'], ids: readonly string[]): void {
  if (ids.length === 0) return
  statement(
    db,
    `UPDATE blocks SET code_header = NULL WHERE id IN (SELECT value FROM json_each(?)) AND code_header IS NOT NULL AND kind IS NOT '${CODE_KIND}'`,
  ).run(JSON.stringify(ids))
}
