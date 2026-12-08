// A value keeps children (FD5, docs/plans/fields.md): written as a heading
// of kind `value` under the block holding it, its children under it, the
// value staying on the holder's drawer line; read back as the value's
// block, with no place of its own.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue, getBlockProperties } from './block-properties.js'
import { writtenValues } from '../../../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `vc000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const BOOK = id(1)
const SUMMARY = id(2)
const RESUMO = id(10)
const OTHER = id(3)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Sapiens', BOOK, `:resumo: [[id:${SUMMARY}][How we got here]]\n`) +
  h(4, 'How we got here', SUMMARY, ':KIND: value\n') +
  h(5, 'money', id(4)) +
  h(5, 'religion', id(5)) +
  h(4, 'A note on the cover', id(6)) +
  h(3, 'Other', OTHER) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'resumo', RESUMO, ':TYPE: free\n:MULTI: false\n')

function withDb(source: string, fn: (ctx: Ctx, db: Database) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-value-children-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    fn({ db, requestOrgSync: () => {} } as Ctx, db)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const childrenOf = (db: Database, parentId: string) =>
  db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position')
    .pluck()
    .all(parentId)

describe('a value that keeps children', () => {
  it('loads as the value, with its children and no place of its own', () =>
    { withDb(SOURCE, (ctx, db) => {
      expect(childrenOf(db, SUMMARY)).toEqual(['money', 'religion'])
      expect(db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(SUMMARY)).toBe(0)
      expect(db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(SUMMARY)).toBeNull()
      // The holder's own children are its own.
      expect(childrenOf(db, BOOK)).toEqual(['A note on the cover'])
      expect(present(present(getBlockProperties(ctx, BOOK)[0]).values[0]).refBlockId).toBe(SUMMARY)
    }) })

  it('writes back as it was read, and a second load reads the same', () =>
    { withDb(SOURCE, (_ctx, db) => {
      const text = serializeWorkspace(db)
      // The value is its node's heading in the book's Properties outline, its
      // rows under it (docs/plans/fields-as-rows.md); no `:KIND: value` (FD5).
      expect(writtenValues(text, BOOK)).toEqual([{ property: 'resumo', definition: RESUMO, title: 'How we got here', id: SUMMARY }])
      expect(text).toMatch(/^\*{6} How we got here\n:PROPERTIES:\n:ID: vc000000-0000-4000-a000-000000000002\n(?::[A-Z]+: .*\n)*:END:\n\*{7} money\n/mu)
      expect(text).not.toContain(':KIND: value')
      // The value's heading comes before the holder's own children.
      expect(text.indexOf('**** How we got here')).toBeLessThan(text.indexOf('**** A note on the cover'))
      withDb(text, (_c, again) => { expect(serializeWorkspace(again)).toBe(text) })
    }) })

  it('takes its first child, which the file then holds', () =>
    { withDb(SOURCE, (ctx, db) => {
      const field = getBlockProperties(ctx, OTHER)
      expect(field).toEqual([])
      const value = createBlock(ctx, 'Short', null, null, 'a0')
      addPropertyValue(ctx, { id: 'f', blockId: OTHER, propertyId: RESUMO }, 'Short', value.block.id)
      createBlock(ctx, 'a first point', null, value.block.id, 'a0')
      const text = serializeWorkspace(db)
      expect(writtenValues(text, OTHER)).toEqual([{ property: 'resumo', definition: RESUMO, title: 'Short', id: value.block.id }])
      expect(text).toMatch(new RegExp(`^(\\*+) Short\\n:PROPERTIES:\\n:ID: ${value.block.id}\\n(?::[A-Z]+: .*\\n)*:END:\\n\\1\\* a first point\\n`, 'mu'))
      withDb(text, (_c, again) => { expect(childrenOf(again, value.block.id)).toEqual(['a first point']) })
    }) })
})
