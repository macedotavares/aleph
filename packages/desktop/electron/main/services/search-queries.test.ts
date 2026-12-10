// A search node whose `:QUERY:` an edit outside Aleph broke (#1477): a
// relation clause with no relation threw inside the search, and the node
// listed nothing with no word why. The reader now marks it for the panel,
// the search runs as none, and the line stays as written until the search
// is edited.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { executeSearchQuery, searchResultIds } from './search.js'
import { getSearchQuery, readSearchQuery, setSearchQuery } from './search-queries.js'

const STAMP = '[2026-12-10 Thu 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `sq000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const HOME = '00000000-0000-0000-0000-000000000008'
const BROKEN = id(1)
const NOT_JSON = id(2)
const WHOLE = id(3)
const LINE = '{"filter":{"kind":"all","children":[{"kind":"relation","target":"x"}]}}'

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'Gone wrong', BROKEN, `:KIND: search\n:QUERY: ${LINE}\n`) +
  h(3, 'Cut short', NOT_JSON, ':KIND: search\n:QUERY: {"filter":{"kind":\n') +
  h(3, 'Words', WHOLE, ':KIND: search\n:QUERY: {"filter":{"kind":"text","text":"river"}}\n') +
  h(3, 'A river walk', id(4))

function withWorkspace(fn: (ctx: Ctx) => Promise<void> | void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-search-queries-'))
  const db = openDatabase(dir)
  return Promise.resolve()
    .then(() => {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    })
    .finally(() => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    })
}

const stored = (ctx: Ctx, blockId: string) => ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(blockId)

describe('a stored search that can’t run', () => {
  it('reads as unreadable for its panel, and as none for the search, which lists nothing and throws nothing', () =>
    withWorkspace(async (ctx) => {
      for (const blockId of [BROKEN, NOT_JSON]) {
        const read = readSearchQuery(ctx, blockId)
        expect(read).toEqual({ filter: null, unreadable: true })
        expect(getSearchQuery(ctx, blockId)).toBeNull()
        await expect(searchResultIds(ctx, blockId)).resolves.toEqual([])
        await expect(executeSearchQuery(ctx, blockId, read ?? { filter: null })).resolves.toEqual([])
      }
      // Its line stays as it was written.
      expect(stored(ctx, BROKEN)).toBe(LINE)
      // A whole one runs as before.
      expect(readSearchQuery(ctx, WHOLE)).toEqual({ filter: { kind: 'text', text: 'river' } })
      expect(await searchResultIds(ctx, WHOLE)).toContain(id(4))
    }))

  it('is replaced when the search is edited, and the reader’s mark is never written', () =>
    withWorkspace((ctx) => {
      // An undo puts back what the panel read before an edit: the mark.
      setSearchQuery(ctx, BROKEN, { filter: null, unreadable: true })
      expect(stored(ctx, BROKEN)).toBe('{"filter":null}')
      setSearchQuery(ctx, BROKEN, { filter: { kind: 'text', text: 'river' } })
      expect(readSearchQuery(ctx, BROKEN)).toEqual({ filter: { kind: 'text', text: 'river' } })
    }))
})
