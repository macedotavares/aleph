// Clippings from a PDF (MD2, docs/plans/media-figures.md): each one a quote
// block under the row whose PDF was open, in page order among the clippings
// there, its place kept as `:NOTER_PAGE:` and the row's PDF as
// `:NOTER_DOCUMENT:`.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { createBlock, getBlock, getBlockTags, getOrCreateTagBlock, updateBlock } from './blocks.js'
import { trashBlock } from './trash.js'
import { getClippingsTag, setClippingsTag } from './tag-clippings.js'
import { clipPassage, clipPosition, listClippings } from './clippings.js'
import { getBlockReferences, getChildren } from './placements.js'
import { duplicateRows } from './paste-rows.js'
import { setBlockKind } from './search.js'

const STAMP = '[2026-10-15 Thu 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HOME = '00000000-0000-0000-0000-000000000008'
const PAPER = 'd2000000-0000-4000-a000-000000000001'
const NOTE = 'd2000000-0000-4000-a000-000000000002'
const AMID = 'd2000000-0000-4000-a000-000000000003'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME)}` +
  `*** [[file:assets/paper.pdf][paper.pdf]]\n${drawer(PAPER)}` +
  `**** My own note under the PDF\n${drawer(NOTE)}` +
  `*** Reading [[file:assets/paper.pdf][the paper]] today\n${drawer(AMID)}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-clippings-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const at = (page: number, top: number | null = null) => ({ page, top, left: null })

describe('where a clipping lands among its siblings', () => {
  const plain = (position: string) => ({ position, place: null })
  const clip = (position: string, page: number, top: number | null = null) => ({ position, place: at(page, top) })

  it('goes last under a row with no clipping yet', () => {
    expect(clipPosition([], at(3, 0.5)) > '').toBe(true)
    const key = clipPosition([plain('a0'), plain('a1')], at(3, 0.5))
    expect(key > 'a1').toBe(true)
  })

  it('goes after the last clipping at or before it, before what follows', () => {
    const key = clipPosition([clip('a0', 1), clip('a1', 3, 0.2), plain('a2'), clip('a3', 5)], at(3, 0.6))
    expect(key > 'a1' && key < 'a2').toBe(true)
    const same = clipPosition([clip('a0', 1), clip('a1', 3, 0.2)], at(3, 0.2))
    expect(same > 'a1').toBe(true)
  })

  it('goes before the first clipping when every one is after it', () => {
    const key = clipPosition([plain('a0'), clip('a1', 4), clip('a2', 6)], at(2))
    expect(key > 'a0' && key < 'a1').toBe(true)
  })

  it('reads a page alone as its top', () => {
    const key = clipPosition([clip('a0', 3), clip('a1', 3, 0.4)], at(3, 0.1))
    expect(key > 'a0' && key < 'a1').toBe(true)
  })
})

describe('a clipping in the index', () => {
  it('is a quote block under the host, in page order, with its place and the host\'s PDF in the file', () => {
    withCtx(ctx => {
      const third = clipPassage(ctx, PAPER, 'From page three.', '(3 . 0.4213)', 'assets/paper.pdf')
      expect(third.block).toMatchObject({ kind: 'quote', content: 'From page three.', clipPlace: '(3 . 0.4213)' })
      expect(third.placement.parentId).toBe(PAPER)
      clipPassage(ctx, PAPER, 'From page one.', '(1 . 0.1)', 'assets/paper.pdf')
      clipPassage(ctx, PAPER, 'Lower on page\nthree, over two lines.', '(3 . 0.9)', 'assets/paper.pdf')
      const order = getChildren(ctx, PAPER).map(c => c.block.content)
      expect(order).toEqual(['My own note under the PDF', 'From page one.', 'From page three.', 'Lower on page three, over two lines.'])
      expect(getBlock(ctx, third.block.id).clipPlace).toBe('(3 . 0.4213)')

      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* \[\[file:assets\/paper\.pdf\]\[paper\.pdf\]\]\n:PROPERTIES:\n(?::[^\n]+\n)*:NOTER_DOCUMENT: assets\/paper\.pdf\n:END:\n/u)
      expect(text).toContain(':KIND: quote\n:NOTER_PAGE: (3 . 0.4213)\n:NOTER_DOCUMENT: assets/paper.pdf\n:END:\n#+begin_quote\nFrom page three.\n#+end_quote\n')
      // The host's own key and one per clipping; the row with the link amid
      // its text has no clipping: no key.
      expect(text.split('NOTER_DOCUMENT').length).toBe(5)
      expect(text).not.toMatch(/Reading \[\[file:assets\/paper\.pdf\]\[the paper\]\] today\n:PROPERTIES:\n(?::[^\n]+\n)*:NOTER_DOCUMENT:/u)
    })
  })

  it('carries its PDF, and lists with every clipping of the PDF wherever it is (MD2b)', () => {
    withCtx(ctx => {
      const under = clipPassage(ctx, PAPER, 'Under the PDF.', '(2 . 0.5)', 'assets/paper.pdf')
      const elsewhere = clipPassage(ctx, AMID, 'Clipped from the row amid text.', '(1 . 0.25)', 'assets/paper.pdf')
      expect(getBlock(ctx, under.block.id).clipDocument).toBe('assets/paper.pdf')
      const text = serializeWorkspace(ctx.db)
      expect(text).toContain(':NOTER_PAGE: (2 . 0.5)\n:NOTER_DOCUMENT: assets/paper.pdf\n:END:\n#+begin_quote\nUnder the PDF.\n#+end_quote\n')
      // Listed for the PDF, from either row.
      const listed = listClippings(ctx, 'assets/paper.pdf', PAPER).map(c => c.id).sort()
      expect(listed).toEqual([under.block.id, elsewhere.block.id].sort())
      expect(listClippings(ctx, 'assets/other.pdf', null)).toEqual([])
      // A quote under the host with a place and no PDF of its own, from
      // before a clipping carried one, is the host's.
      const legacy = createBlock(ctx, 'An older clipping.', null, PAPER, 'zy')
      ctx.db.prepare("UPDATE blocks SET kind = 'quote', clip_place = '3' WHERE id = ?").run(legacy.block.id)
      expect(listClippings(ctx, 'assets/paper.pdf', PAPER).map(c => c.id)).toContain(legacy.block.id)
      expect(listClippings(ctx, 'assets/paper.pdf', null).map(c => c.id)).not.toContain(legacy.block.id)
      // The hoisted PDF lists them all as references, in page order.
      const refs = getBlockReferences(ctx, PAPER, 50, 0, 50, 0, 50, 0, null)
      expect(refs.clippings.map(e => e.block.content)).toEqual(['Clipped from the row amid text.', 'Under the PDF.', 'An older clipping.'])
      expect(refs.clippings[0]!.block.clipDocument).toBe('assets/paper.pdf')
      expect(getBlockReferences(ctx, NOTE, 50, 0, 50, 0, 50, 0, null).clippings).toEqual([])
    })
  })

  // Your answer, 2026-11-13: a clipping's own page lists under References
  // the row holding its PDF, as Clipped from, then the other clippings of
  // the same PDF; with the PDF's row gone, the other clippings alone.
  it('lists on its own page the rows holding its PDF, then the other clippings of the PDF in page order', () => {
    withCtx(ctx => {
      const three = clipPassage(ctx, PAPER, 'From page three.', '(3 . 0.4)', 'assets/paper.pdf')
      const one = clipPassage(ctx, AMID, 'From page one.', '(1 . 0.1)', 'assets/paper.pdf')
      const two = clipPassage(ctx, PAPER, 'From page two.', '(2 . 0.5)', 'assets/paper.pdf')
      const other = clipPassage(ctx, NOTE, 'From another paper.', '(1 . 0.1)', 'assets/other.pdf')
      const refs = getBlockReferences(ctx, two.block.id, 50, 0, 50, 0, 50, 0, null)
      expect(refs.clipDocument).toBe('assets/paper.pdf')
      // Both rows linking the PDF, by when they were made; no clipping among them.
      expect(refs.clippedFrom.map(e => e.block.id)).toEqual([PAPER, AMID])
      expect(refs.otherClippings.map(e => e.block.content)).toEqual(['From page one.', 'From page three.'])
      expect(refs.otherClippings.map(e => e.block.id)).not.toContain(two.block.id)
      expect(refs.otherClippings.map(e => e.block.id)).not.toContain(other.block.id)
      expect(refs.otherClippings[0]!.placement.parentId).toBe(AMID)
      // Any other block lists neither; the PDF's row keeps its Clippings.
      const note = getBlockReferences(ctx, NOTE, 50, 0, 50, 0, 50, 0, null)
      expect([note.clipDocument, note.clippedFrom, note.otherClippings]).toEqual([null, [], []])
      expect(getBlockReferences(ctx, PAPER, 50, 0, 50, 0, 50, 0, null).clippings.map(e => e.block.id)).toEqual([one.block.id, two.block.id, three.block.id])
      // The PDF's rows gone: the other clippings alone.
      trashBlock(ctx, AMID)
      updateBlock(ctx, PAPER, 'a note', null)
      const gone = getBlockReferences(ctx, three.block.id, 50, 0, 50, 0, 50, 0, null)
      expect(gone.clippedFrom).toEqual([])
      expect(gone.otherClippings.map(e => e.block.content)).toEqual(['From page two.'])
    })
  })

  it('takes the clippings tag chosen before it, which the file carries on the tag (Settings › PDFs)', () => {
    withCtx(ctx => {
      const before = clipPassage(ctx, PAPER, 'Made before the choice.', '(1 . 0.1)', 'assets/paper.pdf')
      const tagId = getOrCreateTagBlock(ctx, 'quote')
      setClippingsTag(ctx, tagId)
      expect(getClippingsTag(ctx)).toEqual({ tagId, name: 'quote' })
      const after = clipPassage(ctx, PAPER, 'Made after it.', '(1 . 0.2)', 'assets/paper.pdf')
      expect(getBlockTags(ctx, after.block.id).map(t => t.tag)).toEqual(['quote'])
      expect(getBlockTags(ctx, before.block.id)).toEqual([])
      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(new RegExp(`\\* quote\\n:PROPERTIES:\\n:ID: ${tagId}\\n(?::[A-Z]+: [^\\n]+\\n)*:CLIPPINGS: on\\n:END:\\n`, 'u'))
      setClippingsTag(ctx, null)
      expect(getClippingsTag(ctx)).toBeNull()
      expect(getBlockTags(ctx, clipPassage(ctx, PAPER, 'Made once it is cleared.', '(1 . 0.3)', 'assets/paper.pdf').block.id)).toEqual([])
      expect(serializeWorkspace(ctx.db)).not.toContain(':CLIPPINGS:')
    })
  })

  it('refuses an empty passage, a place it cannot read, and a host that is gone', () => {
    withCtx(ctx => {
      expect(() => clipPassage(ctx, PAPER, '  \n ', '(1 . 0.5)', 'assets/paper.pdf')).toThrow(/A clipping needs a passage/)
      expect(() => clipPassage(ctx, PAPER, 'Text', 'page 1', 'assets/paper.pdf')).toThrow(/A clipping needs its place in the PDF/)
      expect(() => clipPassage(ctx, 'd2000000-0000-4000-a000-0000000000ff', 'Text', '1', 'assets/paper.pdf')).toThrow(/^NotFound: d2000000-0000-4000-a000-0000000000ff/)
    })
  })

  it('keeps its place through a Duplicate, and loses it when it stops being a quote', () => {
    withCtx(ctx => {
      const made = clipPassage(ctx, PAPER, 'A passage.', '(2 . 0.5)', 'assets/paper.pdf')
      const copies = duplicateRows(ctx, { rows: [{ placementId: made.placement.id, blockId: made.block.id }] })
      const copy = getBlock(ctx, copies.rows[0]!.blockId)
      expect(copy).toMatchObject({ kind: 'quote', content: 'A passage.', clipPlace: '(2 . 0.5)' })
      setBlockKind(ctx, made.block.id, null)
      expect(getBlock(ctx, made.block.id).clipPlace).toBeUndefined()
      const row = createBlock(ctx, 'typed', null, PAPER, 'zz')
      setBlockKind(ctx, row.block.id, 'quote')
      expect(getBlock(ctx, row.block.id)).toMatchObject({ kind: 'quote', content: 'typed' })
      expect(getBlock(ctx, row.block.id).clipPlace).toBeUndefined()
    })
  })
})
