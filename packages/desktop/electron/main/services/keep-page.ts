// The kept page (docs/plans/keep-page.md): a web page's article as a page of
// its own, tagged #page, its fields Address, Kept and Archived at, its rows
// the article's blocks (a heading holds the paragraphs after it), the local
// copy a file chip on its first row; and a row under yours linking to it,
// so your row stays its link and keeps its card. Through
// Aleph's own services, one transaction; the window keeps it as one undo
// step. What reads the web is `../keep-page.ts`.

import type { ArticleBlock } from '@aleph/shared'
import type { Ctx } from './context.js'
import { addTag, addTagProperty, createBlock, findOrCreatePropertyDefinition, getTagSchema } from './blocks.js'
import { positionAfterLast } from './positions.js'
import { fieldRowId } from './tag-fields.js'
import { addValueBlock } from './value-blocks.js'
import { nowMs } from './context.js'

/** The tag every kept page takes, made once. */
export const PAGE_TAG = 'page'

/** The page's fields, by name and type. */
const FIELDS: ReadonlyArray<readonly [name: string, type: string]> = [
  ['Address', 'text'],
  ['Kept', 'date'],
  ['Archived at', 'text'],
]

/** The fields' definitions, bound to #page, made where missing. */
function pageFields(ctx: Ctx): Map<string, string> {
  const now = nowMs()
  const bound = new Set(getTagSchema(ctx, PAGE_TAG).map((p) => p.propertyId))
  const out = new Map<string, string>()
  for (const [name, type] of FIELDS) {
    const id = findOrCreatePropertyDefinition(ctx.db, name, now, type)
    if (!bound.has(id)) addTagProperty(ctx, PAGE_TAG, id)
    out.set(name, id)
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
  /** Each archive's address for it. */
  archived: string[]
}

/**
 * Makes the kept page and a row under yours linking to it, in one
 * transaction: their ids.
 */
export function makeKeptPage(ctx: Ctx, input: KeepInput): { pageId: string; linkRowId: string } {
  const { db } = ctx
  return db.transaction(() => {
    const title = plain(input.title) || input.url
    // In the Library, as every tagged page files there.
    const page = createBlock(ctx, title, null, null, 'a0').block.id
    addTag(ctx, page, PAGE_TAG)
    const fields = pageFields(ctx)
    // Each value with its own block, as the field's editor makes it, so the page's fields show it at once.
    const value = (field: string, text: string) => {
      const def = fields.get(field)!
      addValueBlock(ctx, { id: fieldRowId(page, def), blockId: page, propertyId: def }, text, FIELDS.find(([name]) => name === field)![1])
    }
    value('Address', input.url)
    value('Kept', today())
    for (const at of input.archived) value('Archived at', at)
    if (input.copy !== null) createBlock(ctx, `[[file:${input.copy}][${title} (local copy)]]`, null, page, positionAfterLast(db, page))
    // The article: a heading holds what follows it, up to one of its level or higher.
    const stack: Array<{ level: number; id: string }> = []
    for (const block of input.blocks ?? []) {
      if (block.level > 0) while (stack.length > 0 && stack[stack.length - 1]!.level >= block.level) stack.pop()
      const parent = stack[stack.length - 1]?.id ?? page
      const id = createBlock(ctx, plain(block.text), null, parent, positionAfterLast(db, parent)).block.id
      if (block.level > 0) stack.push({ level: block.level, id })
    }
    // A row under yours links to it: yours stays its address, and its card.
    const linkRowId = createBlock(ctx, `[[id:${page}][${title}]]`, null, input.rowId, positionAfterLast(db, input.rowId)).block.id
    return { pageId: page, linkRowId }
  })()
}
