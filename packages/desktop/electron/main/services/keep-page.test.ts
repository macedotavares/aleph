// The kept page (docs/plans/keep-page.md, `keep-page.ts`): a page in the
// Library tagged #page, its fields (the local copy and the picture each a
// file chip in its own), its article's rows alone with a heading holding what
// follows it; in the Library alone, found by its address, since it is its
// link's (your answer of 2026-11-17); its fields made once.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, MONTH_NAMES, present } from '@aleph/shared'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { TAGS_BLOCK_ID } from '@aleph/shared'
import { createBlock, updateBlock } from './block-edits.js'
import { getBlockTags } from './tag-blocks.js'
import { getBlockProperties } from './block-properties.js'
import type { Ctx } from './context.js'
import { keptPagesOf, makeKeptPage } from './keep-page.js'
import { trashBlock } from './trash.js'
import { createPlacement } from './placement-edits.js'
import { getChildren } from './child-rows.js'
import { deleteRendering } from './delete-rendering.js'
import { libraryOrphans } from './library-filing.js'
import { positionAfterLast } from './positions.js'
import { writtenLabel } from './labels.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-keep-page-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

describe('a kept page', () => {
  it('is a page in the Library with its fields, its article as rows and its copy, and no place under the row it was kept from', () => {
    const row = createBlock(ctx(), 'https://example.com/a', null, HOME, positionAfterLast(db, HOME)).block.id
    const made = makeKeptPage(ctx(), {
      url: 'https://example.com/a',
      title: 'On [[keeping]] pages',
      blocks: [
        { level: 0, text: 'An opening.' },
        { level: 2, text: 'Why' },
        { level: 0, text: 'Because links rot.' },
        { level: 3, text: 'How fast' },
        { level: 0, text: 'Fast.' },
        { level: 2, text: 'How' },
        { level: 0, text: 'Keep them.' },
      ],
      copy: 'assets/On keeping pages.html',
      picture: 'assets/On keeping pages (picture).webp',
      archived: ['https://web.archive.org/web/2026/https://example.com/a'],
    })
    expect(getBlockTags(ctx(), made.pageId).map((t) => t.tag)).toEqual(['page'])
    // Its home in the Library, and no other place: it is its link's, found by its address.
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY rowid').pluck().all(made.pageId)).toEqual([LIBRARY_BLOCK_ID])
    const fields = Object.fromEntries(getBlockProperties(ctx(), made.pageId).map((p) => [p.key, p.values.map((v) => writtenLabel(db, v.id) ?? v.value)]))
    expect(fields['Address']).toEqual(['https://example.com/a'])
    expect(fields['Archived at']).toEqual(['https://web.archive.org/web/2026/https://example.com/a'])
    expect(fields['Kept']).toHaveLength(1)
    expect(fields['Local copy']).toEqual(['[[file:assets/On keeping pages.html][On keeping pages]]'])
    expect(fields['Picture']).toEqual(['[[file:assets/On keeping pages (picture).webp][On keeping pages]]'])
    // Each value with its own block, as the field's editor makes it: what a
    // window showing the page's fields draws (a value with none showed only
    // its key until a reload). The Date's holds an Org date.
    const blocksOf = Object.fromEntries(
      getBlockProperties(ctx(), made.pageId).map((p) => [
        p.key,
        p.values.map((v) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get((v as { refBlockId: string | null }).refBlockId ?? '') as string | undefined),
      ]),
    )
    expect(blocksOf['Address']).toEqual(['https://example.com/a'])
    expect(blocksOf['Archived at']).toEqual(['https://web.archive.org/web/2026/https://example.com/a'])
    expect(blocksOf['Local copy']).toEqual(['[[file:assets/On keeping pages.html][On keeping pages]]'])
    expect(blocksOf['Picture']).toEqual(['[[file:assets/On keeping pages (picture).webp][On keeping pages]]'])
    expect(present(blocksOf['Kept'])[0]).toMatch(/^<\d{4}-\d{2}-\d{2} \w{3}>$/)
    expect(present(fields['Kept'])[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const rows = getChildren(ctx(), made.pageId)
    // The rows are the article alone.
    expect(rows.map((r) => r.block.content)).toEqual(['An opening.', 'Why', 'How'])
    const why = present(rows.find((r) => r.block.content === 'Why')).block.id
    expect(getChildren(ctx(), why).map((r) => r.block.content)).toEqual(['Because links rot.', 'How fast'])
    // Nothing under the row it was kept from, which finds it by its address.
    expect(getChildren(ctx(), row)).toEqual([])
    expect(keptPagesOf(ctx(), 'https://example.com/a').map((p) => p.id)).toEqual([made.pageId])
    // In the Library alone, named by the address it keeps: no orphan.
    expect(libraryOrphans(db).has(made.pageId)).toBe(false)
    // A place of it under a row, as pages kept before had, taken away: it stays in the Library.
    createPlacement(ctx(), made.pageId, row, positionAfterLast(db, row), { isReference: true })
    const under = getChildren(ctx(), row)
    expect(under.map((r) => r.block.id)).toEqual([made.pageId])
    expect(deleteRendering(ctx(), present(under[0]).placement.id).kind).toBe('detached')
    expect(getChildren(ctx(), row)).toEqual([])
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(made.pageId)).toEqual([LIBRARY_BLOCK_ID])
    expect(libraryOrphans(db).has(made.pageId)).toBe(false)
    // The files read back as the session wrote them.
    const text = serializeWorkspace(db)
    loadWorkspace(db, text)
    expect(serializeWorkspace(db)).toBe(text)
    // A second keep binds no field twice.
    const again = makeKeptPage(ctx(), { url: 'https://example.com/b', title: 'B', blocks: null, copy: null, archived: [] })
    expect(getBlockProperties(ctx(), again.pageId).filter((p) => p.key === 'Address')).toHaveLength(1)
    expect(getBlockProperties(ctx(), again.pageId).filter((p) => p.key === 'Picture')).toHaveLength(1)
  })

  // CLAUDE.md, rule 12 (docs/plans/own-tags-and-fields.md).
  it('keeps its tag and fields under the names you give them', () => {
    const row = createBlock(ctx(), 'https://example.com/a', null, HOME, positionAfterLast(db, HOME)).block.id
    makeKeptPage(ctx(), { url: 'https://example.com/a', title: 'A', blocks: null, copy: null, archived: [] })
    const named = (name: string) => db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().all(name) as string[]
    const tag = db.prepare('SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? WHERE b.content = ?').pluck().get(TAGS_BLOCK_ID, 'page') as string
    updateBlock(ctx(), tag, 'guardada', null)
    updateBlock(ctx(), present(named('Address')[0]), 'URL', null)
    updateBlock(ctx(), present(named('Kept')[0]), 'Guardada em', null)
    updateBlock(ctx(), present(named('Local copy')[0]), 'Cópia', null)
    updateBlock(ctx(), present(named('Picture')[0]), 'Imagem', null)
    const again = makeKeptPage(ctx(), {
      url: 'https://example.com/b',
      title: 'B',
      blocks: null,
      copy: 'assets/B.html',
      picture: 'assets/B (picture).webp',
      archived: ['https://web.archive.org/b'],
    })
    expect(getBlockTags(ctx(), again.pageId).map((t) => t.tag)).toEqual(['guardada'])
    const fields = Object.fromEntries(getBlockProperties(ctx(), again.pageId).map((p) => [p.key, p.values.map((v) => writtenLabel(db, v.id) ?? v.value)]))
    expect(fields['URL']).toEqual(['https://example.com/b'])
    // The link's toolbar finds the kept page by the field's role, renamed too.
    expect(keptPagesOf(ctx(), 'https://example.com/b').map((p) => p.id)).toEqual([again.pageId])
    expect(fields['Guardada em']).toHaveLength(1)
    expect(fields['Archived at']).toEqual(['https://web.archive.org/b'])
    expect(fields['Cópia']).toEqual(['[[file:assets/B.html][B]]'])
    expect(fields['Imagem']).toEqual(['[[file:assets/B (picture).webp][B]]'])
    expect(named('Address')).toEqual([])
    expect(named('Kept')).toEqual([])
    expect(named('Local copy')).toEqual([])
    expect(named('Picture')).toEqual([])
    expect(named('page')).toEqual([])
  })

  // docs/plans/web-link-pill.md: a link's toolbar shows Open page once its
  // address has a kept page, and keeping it again adds today's version beside it.
  it('is found by its address, the newest first, and today\'s version beside it is dated', () => {
    const row = createBlock(ctx(), 'https://example.com/a', null, HOME, positionAfterLast(db, HOME)).block.id
    expect(keptPagesOf(ctx(), 'https://example.com/a')).toEqual([])
    const first = makeKeptPage(ctx(), { url: 'https://example.com/a', title: 'Example', blocks: null, copy: null, archived: ['https://web.archive.org/a'] })
    expect(first.title).toBe('Example')
    db.prepare('UPDATE blocks SET created_at = created_at - 60000 WHERE id = ?').run(first.pageId)
    const second = makeKeptPage(ctx(), { url: 'https://example.com/a', title: 'Example', blocks: null, copy: null, archived: ['https://web.archive.org/a2'] })
    const d = new Date()
    expect(second.title).toBe(`Example (${d.getDate()} ${String(MONTH_NAMES[d.getMonth()])} ${d.getFullYear()})`)
    expect(keptPagesOf(ctx(), 'https://example.com/a')).toEqual([
      { id: second.pageId, title: second.title },
      { id: first.pageId, title: 'Example' },
    ])
    // Another address finds none; a page in the Trash isn't found.
    expect(keptPagesOf(ctx(), 'https://example.com/b')).toEqual([])
    trashBlock(ctx(), second.pageId)
    expect(keptPagesOf(ctx(), 'https://example.com/a').map((p) => p.id)).toEqual([first.pageId])
  })
})
