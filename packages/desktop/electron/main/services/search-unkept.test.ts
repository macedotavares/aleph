// A search a day draws from its tag's Template, run on the search thread and
// kept nowhere (backlog #1630): its rows are those a run on the main process
// lists, at any limit, with the block it stands under, the blocks above that
// one and the rows in the Trash left out, however short a window runs.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import type { SearchQuery } from '@aleph/shared'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { compileQuery, executeSearchQuery, matchBlocks } from './search.js'
import { SearchKeeper } from './search-kept.js'
import { trashBlock } from './trash.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-search-unkept-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const port = (searches?: SearchKeeper): Ctx => ({ db, requestOrgSync: () => {}, ...(searches === undefined ? {} : { searches }) })
const row = (ctx: Ctx, text: string, parent = HOME): string => createBlock(ctx, text, null, parent, positionAfterLast(db, parent)).block.id
const pears = (limit?: number): SearchQuery => ({ filter: { kind: 'text', text: 'pear' }, ...(limit === undefined ? {} : { limit }) })

/** The thread's run (`search-worker.ts`), counted. */
function onThread() {
  const windows: number[] = []
  const searches = new SearchKeeper({
    margin: 1,
    runs: async (filter, limit, meaning) => {
      windows.push(limit)
      const ctx = port()
      const compiled = await compileQuery(ctx, filter, { meaning })
      return compiled === null ? [] : matchBlocks(ctx, compiled, new Set(), limit, { kept: true })
    },
  })
  return { searches, windows }
}

describe('a search a day draws, run on the search thread', () => {
  it('lists what a run on the main process lists, widening a window the rows left out made short', async () => {
    const ctx = port()
    const old = Array.from({ length: 6 }, (_, n) => row(ctx, `pear ${String(n)}`))
    // Newest first, so the first windows hold little but rows the search never lists.
    const above = row(ctx, 'pear orchard')
    const day = row(ctx, 'pear day', above)
    const source = row(ctx, 'Pears', day)
    for (let n = 0; n < 3; n++) trashBlock(ctx, row(ctx, `pear gone ${String(n)}`))
    for (const limit of [undefined, 1, 2, 3, 5, 6, 7]) {
      const { searches, windows } = onThread()
      const at = { under: day, day }
      const here = await executeSearchQuery(ctx, source, pears(limit), at)
      const there = await executeSearchQuery(port(searches), source, pears(limit), at)
      expect(there).toEqual(here)
      const listed = here.map((r) => r.block.id)
      expect(listed.every((id) => old.includes(id) || id === source)).toBe(true)
      expect(listed).toHaveLength(Math.min(limit ?? 7, 7))
      expect(windows.length).toBeGreaterThan(0)
      // Nothing is kept for it.
      expect(searches.heldCount(source)).toBeNull()
    }
  })

  it('runs on the main process when the thread can’t', async () => {
    const ctx = port()
    const pear = row(ctx, 'pear')
    const day = row(ctx, 'A day')
    const searches = new SearchKeeper({ runs: () => Promise.resolve(null) })
    const results = await executeSearchQuery(port(searches), day, pears(), { under: day, day })
    expect(results.map((r) => r.block.id)).toEqual([pear])
  })
})
