// The icon a tag gives its nodes (docs/plans/tag-icons.md): the tag's own
// `:ICON:`, read with its colour, passed down to the tags that extend it,
// set by the same write a node's icon is, and kept by a rename.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { blobId, recordOrgFiles } from '../org-file-state.js'
import { loadWorkspace } from '../org-sync/load.js'
import { loadSerializeData } from '../org-sync/serialize-data.js'
import { buildSnapshot } from '../org-sync/snapshot.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getBlock } from './block-reads.js'
import { listNodeIcons, setNodeIcon } from './node-looks.js'
import { listTagColors, listTagIcons } from './tag-colors.js'
import { renameTag } from './tag-edits.js'
import { trashBlock } from './trash.js'

const BOOK = 'ab000000-0000-4000-a000-000000000001'
const NOVEL = 'ab000000-0000-4000-a000-000000000002'
const PLACE = 'ab000000-0000-4000-a000-000000000003'
const DUNES = 'ab000000-0000-4000-a000-000000000004'

const heading = (stars: string, text: string, id: string, keys = '') =>
  `${stars} ${text}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-12-28 Mon 09:00]\n${keys}:END:\n`

const SOURCE =
  heading('*', 'Root', '00000000-0000-0000-0000-000000000001') +
  heading('**', 'Home', '00000000-0000-0000-0000-000000000008') +
  heading('***', 'The dunes  :novel:', DUNES) +
  heading('**', 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading('***', 'book', BOOK, ':COLOR: teal\n:ICON: 📚\n') +
  heading('***', 'novel', NOVEL, ':COLOR: red\n:EXTENDS: book\n') +
  heading('***', 'place', PLACE, ':COLOR: amber\n')

function withCtx(fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tag-icons-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Each tag's icon as its settings row shows it: the emoji, and the tag it comes from. */
const given = (ctx: Ctx) => Object.fromEntries(listTagColors(ctx).map((t) => [t.tag, [t.icon, t.iconFrom]]))
const NONE = [undefined, undefined]

describe('a tag’s icon', () => {
  it('is read from its drawer, and a tag that extends it takes it, named as from it', () => {
    withCtx((ctx) => {
      expect(given(ctx)).toEqual({ book: ['📚', undefined], novel: ['📚', 'book'], place: NONE })
      expect(listTagIcons(ctx.db)).toEqual(
        new Map([
          ['book', '📚'],
          ['novel', '📚'],
        ]),
      )
      // The tag itself shows none, nor do its nodes carry a copy.
      expect(getBlock(ctx, BOOK).icon).toBeUndefined()
      expect(listNodeIcons(ctx.db)).toEqual([])
      expect(serializeWorkspace(ctx.db)).toContain(':COLOR: teal')
      expect(serializeWorkspace(ctx.db).match(/:ICON: /gu)).toHaveLength(1)
    })
  })

  it('set on a tag, wins over its parent’s; taken away, gives the parent’s back', () => {
    withCtx((ctx) => {
      setNodeIcon(ctx, NOVEL, '🐉')
      expect(given(ctx)).toEqual({ book: ['📚', undefined], novel: ['🐉', undefined], place: NONE })
      expect(serializeWorkspace(ctx.db)).toContain(':ICON: 🐉')
      setNodeIcon(ctx, NOVEL, null)
      expect(given(ctx)['novel']).toEqual(['📚', 'book'])
    })
  })

  it('stays with the tag through a rename, and goes with it to the Trash', () => {
    withCtx((ctx) => {
      renameTag(ctx, 'book', 'reading')
      expect(given(ctx)).toEqual({ reading: ['📚', undefined], novel: ['📚', 'reading'], place: NONE })
      trashBlock(ctx, BOOK)
      expect(given(ctx)).toEqual({ novel: NONE, place: NONE })
    })
  })

  it('reaches the phone as the icon of each node with the tag and none of its own', () => {
    withCtx((ctx) => {
      recordOrgFiles(ctx.db, new Map([['home.org', { blob: blobId(SOURCE), size: SOURCE.length, mtimeMs: 0 }]]), [], { all: [] }, 'test')
      const snapshot = () => present(buildSnapshot(ctx, loadSerializeData(ctx.db)))
      const icon = (id: string) => snapshot().nodes[id]?.icon
      expect(icon(DUNES)).toBe('📚')
      expect(icon(BOOK)).toBeUndefined()
      setNodeIcon(ctx, DUNES, '🧭')
      expect(icon(DUNES)).toBe('🧭')
      setNodeIcon(ctx, DUNES, null)
      setNodeIcon(ctx, BOOK, null)
      expect(icon(DUNES)).toBeUndefined()
    })
  })

  it('is one emoji, as a node’s is', () => {
    withCtx((ctx) => {
      expect(() => {
        setNodeIcon(ctx, PLACE, 'two words')
      }).toThrow('an icon is one emoji')
    })
  })
})
