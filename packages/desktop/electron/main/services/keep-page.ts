// The kept page (docs/plans/keep-page.md): a web page's article as a page of
// its own, tagged #page, its fields Address, Kept, Archived at, Local copy and
// Picture (each found by its role, whatever you name it: CLAUDE.md, rule 12,
// `own-roles.ts`), the copy and the picture each a file chip in its field; its
// rows the article's blocks alone (a heading holds the paragraphs after it);
// and the page placed under your row, as
// a row holding its link becomes as it loses focus (`convertToClone`), so
// your row stays its link and keeps its card. Through
// Aleph's own services, one transaction; the window keeps it as one undo
// step. What reads the web is `../keep-page.ts`.

import { OWN_FIELDS, type ArticleBlock, type OwnFieldRole } from '@aleph/shared'
import type { Ctx } from './context.js'
import { addTagProperty, createBlock, getTagSchema } from './blocks.js'
import { addOwnTag, ownField } from './own-roles.js'
import { positionAfterLast } from './positions.js'
import { convertToClone } from './placements.js'
import { fieldRowId } from './tag-fields.js'
import { addValueBlock } from './value-blocks.js'

/** The page's fields, by their roles. */
const FIELDS: readonly OwnFieldRole[] = [
  'kept-page-address',
  'kept-page-date',
  'kept-page-archived-at',
  'kept-page-copy',
  'kept-page-picture',
]

/** The fields' definitions by role, bound to the kept pages' tag `tag`, made where missing. */
function pageFields(ctx: Ctx, tag: string): Map<OwnFieldRole, string> {
  const bound = new Set(getTagSchema(ctx, tag).map((p) => p.propertyId))
  const out = new Map<OwnFieldRole, string>()
  for (const role of FIELDS) {
    const id = ownField(ctx, role)
    if (!bound.has(id)) addTagProperty(ctx, tag, id)
    out.set(role, id)
  }
  return out
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** An article's text as a heading's label: plain, its brackets kept out of links. */
const plain = (text: string) => text.replace(/\[\[|\]\]/g, '').trim()

export interface KeepInput {
  /** The row whose link was kept. */
  rowId: string
  url: string
  title: string
  /** The article's blocks, or null when the article wasn't asked for or failed. */
  blocks: ArticleBlock[] | null
  /** The local copy's path in the folder (`assets/…`), when one was saved. */
  copy: string | null
  /** The picture of the whole page (`assets/…`, WebP), when one was taken. */
  picture?: string | null
  /** Each archive's address for it. */
  archived: string[]
}

/**
 * Makes the kept page and places it under your row, in one transaction: its
 * id. The place is a reference, as a row holding one link becomes when it
 * loses focus (`convertToClone`); a row left holding the link was made a
 * reference by the next load, so the files read otherwise than the session
 * wrote them (2026-11-17).
 */
export function makeKeptPage(ctx: Ctx, input: KeepInput): { pageId: string } {
  const { db } = ctx
  return db.transaction(() => {
    const title = plain(input.title) || input.url
    // In the Library, as every tagged page files there.
    const page = createBlock(ctx, title, null, null, 'a0').block.id
    const fields = pageFields(ctx, addOwnTag(ctx, page, 'kept-pages'))
    // Each value with its own block, as the field's editor makes it, so the page's fields show it at once.
    const value = (role: OwnFieldRole, text: string) => {
      const def = fields.get(role)!
      addValueBlock(ctx, { id: fieldRowId(page, def), blockId: page, propertyId: def }, text, OWN_FIELDS[role].type)
    }
    value('kept-page-address', input.url)
    value('kept-page-date', today())
    for (const at of input.archived) if (at.trim() !== '') value('kept-page-archived-at', at)
    // The copy and the picture in their own fields, each a file chip named by
    // the page (your word, 2026-11-17): the rows are the article alone. The
    // picture's figure starts closed, as every file chip's does.
    if (input.copy !== null) value('kept-page-copy', `[[file:${input.copy}][${title}]]`)
    if (input.picture != null) value('kept-page-picture', `[[file:${input.picture}][${title}]]`)
    // The article: a heading holds what follows it, up to one of its level or higher.
    const stack: Array<{ level: number; id: string }> = []
    for (const block of input.blocks ?? []) {
      if (block.level > 0) while (stack.length > 0 && stack[stack.length - 1]!.level >= block.level) stack.pop()
      const parent = stack[stack.length - 1]?.id ?? page
      const id = createBlock(ctx, plain(block.text), null, parent, positionAfterLast(db, parent)).block.id
      if (block.level > 0) stack.push({ level: block.level, id })
    }
    // Under yours, the page itself: yours stays its address, and its card.
    const link = createBlock(ctx, `[[id:${page}][${title}]]`, null, input.rowId, positionAfterLast(db, input.rowId))
    convertToClone(ctx, link.placement.id, page, true)
    return { pageId: page }
  })()
}
