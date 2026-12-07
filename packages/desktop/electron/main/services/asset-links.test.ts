// A renamed attachment's links follow it, wherever they are
// (docs/plans/clones-pills-links.md, the image page).

import { describe, expect, it } from 'vitest'
import { fileNodeFor, relinkAsset } from './asset-links.js'
import { getBlock } from './block-reads.js'
import type { Ctx } from './context.js'
import { trashBlock } from './trash.js'
import { withIndex } from '../../../test-support/with-index.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ROW = 'al000000-0000-4000-a000-000000000001'
const COPY = 'al000000-0000-4000-a000-000000000002'
const OWN = 'al000000-0000-4000-a000-000000000003'
const OTHER = 'al000000-0000-4000-a000-000000000004'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** [[file:assets/beach.png][beach.png]]\n${drawer(ROW)}` +
  `*** a copy: [[file:assets/beach.png][beach.png]] and more\n${drawer(COPY)}` +
  `*** labelled [[file:assets/beach.png][the sea]]\n${drawer(OWN)}` +
  `*** another [[file:assets/beach-2.png][beach-2.png]]\n${drawer(OTHER)}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  return withIndex(SOURCE, fn)
}

describe('a renamed attachment', () => {
  it('moves every link to it, its name with it, and keeps a label of its own', () => {
    withCtx(ctx => {
      const touched = relinkAsset(ctx, 'assets/beach.png', 'assets/praia.png')
      expect(touched.map(t => t.id).sort()).toEqual([ROW, COPY, OWN].sort())
      expect(getBlock(ctx, ROW).content).toBe('[[file:assets/praia.png][praia.png]]')
      expect(getBlock(ctx, COPY).content).toBe('a copy: [[file:assets/praia.png][praia.png]] and more')
      expect(getBlock(ctx, OWN).content).toBe('labelled [[file:assets/praia.png][the sea]]')
      // A file whose name starts the same is another file.
      expect(getBlock(ctx, OTHER).content).toBe('another [[file:assets/beach-2.png][beach-2.png]]')
    })
  })

  it('moves a trashed block\'s link too, and the widths', () => {
    withCtx(ctx => {
      trashBlock(ctx, COPY)
      ctx.db.prepare('INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)').run(ROW, 'assets/beach.png', 200, 0)
      relinkAsset(ctx, 'assets/beach.png', 'assets/praia.png')
      expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(COPY)).toContain('assets/praia.png')
      expect(ctx.db.prepare('SELECT path FROM asset_widths WHERE block_id = ?').pluck().get(ROW)).toBe('assets/praia.png')
    })
  })

  // A clipping names its PDF by `:NOTER_DOCUMENT:`, and the row it was
  // clipped under does too: a rename moved the links and left both on the
  // old name, so the source arrow opened a file no longer there, in a blank
  // viewer titled with the old name (backlog #1353).
  it("moves a clipping's PDF with it, and its host's", () => {
    const host = 'al000000-0000-4000-a000-000000000005'
    const clip = 'al000000-0000-4000-a000-000000000006'
    const elsewhere = 'al000000-0000-4000-a000-000000000007'
    withIndex(
      SOURCE +
        `*** [[file:assets/notes.pdf][notes.pdf]]\n${drawer(host, ':NOTER_DOCUMENT: assets/notes.pdf\n')}` +
        `**** a passage kept\n${drawer(clip, ':KIND: quote\n:NOTER_PAGE: 3\n:NOTER_DOCUMENT: assets/notes.pdf\n')}` +
        `*** another passage\n${drawer(elsewhere, ':KIND: quote\n:NOTER_PAGE: 1\n:NOTER_DOCUMENT: assets/notes-2.pdf\n')}`,
      ctx => {
        relinkAsset(ctx, 'assets/notes.pdf', 'assets/reading.pdf')
        const documentOf = (id: string) => ctx.db.prepare('SELECT clip_document FROM blocks WHERE id = ?').pluck().get(id)
        expect(documentOf(clip)).toBe('assets/reading.pdf')
        expect(documentOf(host)).toBe('assets/reading.pdf')
        expect(documentOf(elsewhere)).toBe('assets/notes-2.pdf')
        expect(getBlock(ctx, clip).clipDocument).toBe('assets/reading.pdf')
      },
    )
  })
})

// A copied chip pasted alone on a row joins the node holding its file
// (docs/plans/clones-pills-links.md, "do what I mean").
describe('the node a pasted file link joins', () => {
  it('is the file node holding the file, never the row itself, nor a row with more text', () => {
    withCtx(ctx => {
      expect(fileNodeFor(ctx, 'assets/beach.png', 'pasted')).toBe(ROW)
      expect(fileNodeFor(ctx, 'assets/beach.png', ROW)).toBeNull()
      expect(fileNodeFor(ctx, 'assets/praia.png', 'pasted')).toBeNull()
    })
  })

  it('is none once that node is in the trash', () => {
    withCtx(ctx => {
      trashBlock(ctx, ROW)
      expect(fileNodeFor(ctx, 'assets/beach.png', 'pasted')).toBeNull()
    })
  })
})
