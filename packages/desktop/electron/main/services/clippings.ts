// Clippings from a PDF (MD2, MD2b, docs/plans/media-figures.md): a passage
// selected in the viewer becomes a quote block under the row whose PDF was
// open, in page order among the clippings already there, as org-noter keeps
// a document's notes. Its place is `:NOTER_PAGE:` in the file, and the PDF
// it came from `:NOTER_DOCUMENT:`, so it keeps its PDF wherever it is
// moved.

import { QUOTE_KIND,
  generateKeyBetween,
  noterPage,
  type BlockWithPlacement,
  type Clipping,
  type NoterPlace, present } from '@aleph/shared'
import { addTag } from './tag-edits.js'
import { createBlock } from './block-edits.js'
import { getClippingsTag } from './tag-clippings.js'
import { AppError, type Ctx } from './context.js'

/** A child of the host as the order reads it: its position key, and its place when it is a clipping. */
export interface SiblingPlace {
  position: string
  place: NoterPlace | null
}

/** Earlier in the PDF, or the same place: the page, then the height, then the width; a page alone is its top. */
function atOrBefore(a: NoterPlace, b: NoterPlace): boolean {
  if (a.page !== b.page) return a.page < b.page
  const top = (p: NoterPlace) => p.top ?? 0
  if (top(a) !== top(b)) return top(a) < top(b)
  return (a.left ?? 0) <= (b.left ?? 0)
}

/**
 * The position key a new clipping at `place` takes among `siblings`, in
 * their order: after the last clipping at or before it; with none before
 * and some after, before the first; with no clipping at all, last.
 */
export function clipPosition(siblings: readonly SiblingPlace[], place: NoterPlace): string {
  let last = -1
  let first = -1
  for (const [i, s] of siblings.entries()) {
    if (s.place === null) continue
    if (first === -1) first = i
    if (atOrBefore(s.place, place)) last = i
  }
  const after = (i: number) => generateKeyBetween(present(siblings[i]).position, siblings[i + 1]?.position ?? null)
  const before = (i: number) => generateKeyBetween(siblings[i - 1]?.position ?? null, present(siblings[i]).position)
  if (last !== -1) return after(last)
  if (first !== -1) return before(first)
  return generateKeyBetween(siblings[siblings.length - 1]?.position ?? null, null)
}

/** Every live clipping: a quote block with a place in its PDF. What draws a link to one with its mark. */
export function listClippingIds(ctx: Ctx): string[] {
  const rows = ctx.db
    .prepare(
      `SELECT id FROM blocks WHERE kind = '${QUOTE_KIND}' AND clip_place IS NOT NULL ` +
        `AND id NOT IN (SELECT block_id FROM trash) ORDER BY id`,
    )
    .all() as Array<{ id: string }>
  return rows.map((r) => r.id)
}

/**
 * Make the quote block for a passage clipped at `place` (a `:NOTER_PAGE:`
 * value) from the PDF at `path`, under `hostId`, the row whose PDF was
 * open, and return it with its placement. The renderer records it as a
 * creation, so undo trashes it.
 */
export function clipPassage(ctx: Ctx, hostId: string, passage: string, place: string, path: string): BlockWithPlacement {
  const { db } = ctx
  const text = passage.replaceAll(/\s*\n\s*/gu, ' ').trim()
  if (text === '') throw AppError.invalidInput('A clipping needs a passage.')
  const where = noterPage(place)
  if (where === null) throw AppError.invalidInput('A clipping needs its place in the PDF.')
  const document = path.trim()
  if (document === '') throw AppError.invalidInput('A clipping needs its PDF.')
  if (
    db.prepare('SELECT EXISTS(SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash))').pluck().get(hostId) !== 1
  ) {
    throw AppError.notFound(hostId)
  }
  const siblings = (
    db
      .prepare(
        'SELECT p.position, b.kind, b.clip_place FROM placements p JOIN blocks b ON b.id = p.block_id ' +
          'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
          'ORDER BY p.position ASC, p.rowid ASC',
      )
      .all(hostId) as Array<{ position: string; kind: string | null; clip_place: string | null }>
  ).map(r => ({ position: r.position, place: r.kind === QUOTE_KIND ? noterPage(r.clip_place) : null }))
  const made = db.transaction(() => {
    const block = createBlock(ctx, text, null, hostId, clipPosition(siblings, where))
    db.prepare('UPDATE blocks SET kind = ?, clip_place = ?, clip_document = ? WHERE id = ?').run(
      QUOTE_KIND,
      place.trim(),
      document,
      block.block.id,
    )
    block.block.kind = QUOTE_KIND
    block.block.clipPlace = place.trim()
    block.block.clipDocument = document
    // The host names the PDF too, once, when its text links it: an
    // org-noter root in Emacs, over every clipping under it.
    db.prepare(
      'UPDATE blocks SET clip_document = ? WHERE id = ? AND clip_document IS NULL AND instr(content, ?) > 0',
    ).run(document, hostId, `[[file:${document}]`)
    // The workspace's clippings tag, chosen in Settings › PDFs.
    const tag = getClippingsTag(ctx)
    if (tag !== null) addTag(ctx, block.block.id, tag.name)
    return block
  })()
  ctx.requestOrgSync()
  return made
}

/**
 * The clippings of the PDF at `path`, wherever they are, for the viewer's
 * marks (MD2b): every quote block with a place that names the PDF, and
 * the quote blocks with a place under `hostId` that name none, from
 * before a clipping carried its PDF.
 */
export function listClippings(ctx: Ctx, path: string, hostId: string | null): Clipping[] {
  const rows = ctx.db
    .prepare(
      `SELECT DISTINCT b.id, b.content, b.clip_place FROM blocks b ` +
        `LEFT JOIN placements p ON p.block_id = b.id ` +
        `WHERE b.kind = '${QUOTE_KIND}' AND b.clip_place IS NOT NULL AND b.id NOT IN (SELECT block_id FROM trash) ` +
        `AND (b.clip_document = ? OR (b.clip_document IS NULL AND p.parent_id = ?)) ` +
        `ORDER BY b.id`,
    )
    .all(path, hostId) as Array<{ id: string; content: string; clip_place: string }>
  const out: Clipping[] = []
  for (const r of rows) {
    const place = noterPage(r.clip_place)
    if (place !== null) out.push({ id: r.id, passage: r.content, place })
  }
  return out
}
