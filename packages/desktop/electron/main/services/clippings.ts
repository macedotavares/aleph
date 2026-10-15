// Clippings from a PDF (MD2, docs/plans/media-figures.md): a passage selected
// in the viewer becomes a quote block under the row whose PDF was open, in
// page order among the clippings already there, as org-noter keeps a
// document's notes. Its place is `:NOTER_PAGE:` in the file.

import { QUOTE_KIND, generateKeyBetween, noterPage, type BlockWithPlacement, type NoterPlace } from '@aleph/shared'
import { createBlock } from './blocks.js'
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
  const after = (i: number) => generateKeyBetween(siblings[i]!.position, siblings[i + 1]?.position ?? null)
  const before = (i: number) => generateKeyBetween(siblings[i - 1]?.position ?? null, siblings[i]!.position)
  if (last !== -1) return after(last)
  if (first !== -1) return before(first)
  return generateKeyBetween(siblings[siblings.length - 1]?.position ?? null, null)
}

/**
 * Make the quote block for a passage clipped at `place` (a `:NOTER_PAGE:`
 * value) under `hostId`, the row whose PDF was open, and return it with its
 * placement. The renderer records it as a creation, so undo trashes it.
 */
export function clipPassage(ctx: Ctx, hostId: string, passage: string, place: string): BlockWithPlacement {
  const { db } = ctx
  const text = passage.replaceAll(/\s*\n\s*/gu, ' ').trim()
  if (text === '') throw AppError.invalidInput('A clipping needs a passage.')
  const where = noterPage(place)
  if (where === null) throw AppError.invalidInput('A clipping needs its place in the PDF.')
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
    db.prepare('UPDATE blocks SET kind = ?, clip_place = ? WHERE id = ?').run(QUOTE_KIND, place.trim(), block.block.id)
    block.block.kind = QUOTE_KIND
    block.block.clipPlace = place.trim()
    return block
  })()
  ctx.requestOrgSync()
  return made
}
