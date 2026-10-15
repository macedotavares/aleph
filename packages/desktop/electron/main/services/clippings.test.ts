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
import { createBlock, getBlock } from './blocks.js'
import { clipPassage, clipPosition } from './clippings.js'
import { getChildren } from './placements.js'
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
      const third = clipPassage(ctx, PAPER, 'From page three.', '(3 . 0.4213)')
      expect(third.block).toMatchObject({ kind: 'quote', content: 'From page three.', clipPlace: '(3 . 0.4213)' })
      expect(third.placement.parentId).toBe(PAPER)
      clipPassage(ctx, PAPER, 'From page one.', '(1 . 0.1)')
      clipPassage(ctx, PAPER, 'Lower on page\nthree, over two lines.', '(3 . 0.9)')
      const order = getChildren(ctx, PAPER).map(c => c.block.content)
      expect(order).toEqual(['My own note under the PDF', 'From page one.', 'From page three.', 'Lower on page three, over two lines.'])
      expect(getBlock(ctx, third.block.id).clipPlace).toBe('(3 . 0.4213)')

      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* \[\[file:assets\/paper\.pdf\]\[paper\.pdf\]\]\n:PROPERTIES:\n(?::[^\n]+\n)*:NOTER_DOCUMENT: assets\/paper\.pdf\n:END:\n/u)
      expect(text).toContain(':KIND: quote\n:NOTER_PAGE: (3 . 0.4213)\n:END:\n#+begin_quote\nFrom page three.\n#+end_quote\n')
      // The row with the link amid its text has no clipping: no key.
      expect(text.split('NOTER_DOCUMENT').length).toBe(2)
    })
  })

  it('refuses an empty passage, a place it cannot read, and a host that is gone', () => {
    withCtx(ctx => {
      expect(() => clipPassage(ctx, PAPER, '  \n ', '(1 . 0.5)')).toThrow()
      expect(() => clipPassage(ctx, PAPER, 'Text', 'page 1')).toThrow()
      expect(() => clipPassage(ctx, 'd2000000-0000-4000-a000-0000000000ff', 'Text', '1')).toThrow()
    })
  })

  it('keeps its place through a Duplicate, and loses it when it stops being a quote', () => {
    withCtx(ctx => {
      const made = clipPassage(ctx, PAPER, 'A passage.', '(2 . 0.5)')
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
