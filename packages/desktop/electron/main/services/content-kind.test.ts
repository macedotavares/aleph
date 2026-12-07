// What a block's text holds (FD3, docs/plans/fields.md): `blocks.type`,
// written by triggers whenever the text is, and the Kind clause over it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { createBlock, updateBlock } from './block-edits.js'
import { executeSearchQuery } from './search.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `ck000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const HOME = '00000000-0000-0000-0000-000000000008'
const DAY = id(9)
const SEARCH = id(10)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'Call the bank <2026-10-12 Mon>', id(1)) +
  h(3, `Lunch on [[id:${DAY}][Friday, 9 October]]`, id(2)) +
  h(3, `See [[id:${id(5)}][Ana]]`, id(3)) +
  h(3, 'Read https://example.com', id(4)) +
  h(3, 'Ana', id(5)) +
  h(3, '42', id(6)) +
  h(3, 'Plain words, 3 of them', id(7)) +
  h(3, '', id(8), ':KIND: code\n') +
  '#+begin_src\nx = [[1]]\n#+end_src\n' +
  h(3, 'Finds', SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"block-kind","is":"date"}}\n')

function withWorkspace(fn: (ctx: Ctx) => Promise<void> | void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-content-kind-'))
  const db = openDatabase(dir)
  return Promise.resolve()
    .then(() => {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} } as Ctx)
    })
    .finally(() => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    })
}

const typeOf = (ctx: Ctx, blockId: string) => ctx.db.prepare('SELECT type FROM blocks WHERE id = ?').pluck().get(blockId)

describe('what a block holds', () => {
  it('is read from the text at load', () =>
    withWorkspace((ctx) => {
      expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => typeOf(ctx, id(n)))).toEqual([
        'date', 'date', 'link', 'link', null, 'number', null, null,
      ])
    }))

  it('follows the text as it is edited, and a new row', () =>
    withWorkspace((ctx) => {
      updateBlock(ctx, id(7), '3.5', null)
      expect(typeOf(ctx, id(7))).toBe('number')
      updateBlock(ctx, id(6), 'forty-two', null)
      expect(typeOf(ctx, id(6))).toBe(null)
      const row = createBlock(ctx, 'Meet <2026-10-20 Tue 10:00>', null, HOME, 'zz')
      expect(typeOf(ctx, row.block.id)).toBe('date')
    }))

  it('is a Kind clause: a date, a link, a number', () =>
    withWorkspace(async (ctx) => {
      const found = async (is: string) =>
        (await executeSearchQuery(ctx, SEARCH, { filter: { kind: 'block-kind', is } as never })).map((r) => r.block.id).sort()
      expect(await found('date')).toEqual([id(1), id(2)].sort())
      expect(await found('link')).toEqual([id(3), id(4)].sort())
      expect(await found('number')).toEqual([id(6)])
    }))
})
