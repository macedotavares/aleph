// EA8's search thread (docs/plans/ea8-search-kept-current.md, §5): the
// thread runs a query whole on a read-only connection of its own, as the
// main process would, and sees what the main process writes; and the kept
// results take a run that comes back after writes landed, re-testing them.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'
import { NO_VIEW, type FilterNode, type SearchQuery } from '@aleph/shared'
import { FILM, HOME, MENTION, PERSON, PROJECT, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { present } from '../../../test-support/present.js'
import { ChangeSets } from '../change-sets.js'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getOrCreateDate } from './calendar-dates.js'
import { addTag } from './tag-edits.js'
import { createBlock } from './block-edits.js'
import { updatePropertyDefinition } from './property-definitions.js'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { compileQuery, executeSearchQuery, matchBlocks, readSearchResults, setBlockKind, type SearchMatch } from './search.js'
import { getSearchQuery, setSearchQuery } from './search-queries.js'
import { SearchKeeper } from './search-kept.js'
import { readCalendarYears } from './calendar-blocks.js'
import { startSearchRuns } from './search-runs.js'
import { unlinkedRule } from './unlinked-mentions.js'
import { unlinkedColumns } from './unlinked-kept.js'
import { holderColumns } from './holders-kept.js'
import { sortWhole } from './list-kept.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-search-runs-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const TASKS: FilterNode = { kind: 'tag', op: 'has-any', tags: ['task'] }

/** The query run here, as the thread runs it: by its blocks' own rows. */
async function here(filter: FilterNode, limit: number): Promise<SearchMatch[]> {
  const compiled = await compileQuery(ctx, structuredClone(filter))
  return compiled === null ? [] : matchBlocks(ctx, compiled, new Set(), limit, { kept: true })
}

describe('the search thread', () => {
  it('runs a query as the main process does, and reads what it writes', async () => {
    // The thread's TypeScript runs through tsx, by a shim that registers it.
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../search-worker.ts')
    const runs = startSearchRuns({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(dir, DB_FILENAME),
    })
    try {
      expect(await runs.run(TASKS, 50, null)).toEqual(await here(TASKS, 50))
      addTag(ctx, STEP, 'task')
      const after = await runs.run(TASKS, 50, null)
      expect(after).toEqual(await here(TASKS, 50))
      expect(after?.map(m => m.id)).toContain(STEP)
      const field: FilterNode = { kind: 'property', key: 'status', op: 'exists', values: [] }
      expect(await runs.run(field, 50, null)).toEqual(await here(field, 50))
      // A query by meaning comes with its pool, keyed by its own clauses (P5):
      // the thread has no semantic index, and matches the pool it is given.
      const pool = [PROJECT, PERSON, MENTION, FILM].map((blockId, i) => ({ blockId, score: 1 - i / 10 }))
      const byMeaning: Ctx = { ...ctx, semantic: { pool: async () => pool } as unknown as NonNullable<Ctx['semantic']> }
      const ranked: FilterNode = { kind: 'any', children: [{ kind: 'meaning', text: 'rows', count: 4 }, TASKS] }
      const compiled = (await compileQuery(byMeaning, structuredClone(ranked)))!
      const thread = await runs.run(compiled.filter, 50, compiled.meaning)
      expect(thread).toEqual(matchBlocks(ctx, compiled, new Set(), 50, { kept: true }))
      expect(thread!.length).toBeGreaterThan((await here(TASKS, 50)).length)
    } finally {
      runs.stop()
    }
  }, 60_000)

  it("reads a page's Unlinked mentions as the main process does (EA15b part 10)", async () => {
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../search-worker.ts')
    const runs = startSearchRuns({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(dir, DB_FILENAME),
    })
    try {
      const page = createBlock(ctx, 'Porto', null, HOME, positionAfterLast(db, HOME)).block.id
      for (const text of ['went to Porto', 'see https://porto.example and Porto', `[[id:${page}][Porto]] again`]) createBlock(ctx, text, null, HOME, positionAfterLast(db, HOME))
      const rule = unlinkedRule(ctx, page)!
      const thread = await runs.unlinked(page, rule)
      expect(thread).toEqual(unlinkedColumns(ctx, page, rule))
      expect(thread!.places).toHaveLength(2)
    } finally {
      runs.stop()
    }
  }, 60_000)

  it("reads the Calendar's days as the main process does (E110)", async () => {
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../search-worker.ts')
    const runs = startSearchRuns({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(dir, DB_FILENAME),
    })
    try {
      getOrCreateDate(ctx, 2026, 11, 3)
      getOrCreateDate(ctx, 2025, 12, 30)
      const thread = await runs.days()
      expect(thread).toEqual(readCalendarYears(db))
      expect(thread?.flatMap((y) => y.days)).toHaveLength(3)
    } finally {
      runs.stop()
    }
  }, 60_000)
})

// The thread's other asks, its reopening after the index is built again, and a thread that exits (MB14,
// docs/test-audit.md).
describe('the search thread, asked for orders and holders', () => {
  const real = () => {
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../search-worker.ts')
    return startSearchRuns({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(dir, DB_FILENAME),
    })
  }

  it("sorts a list in its view's order as the main process does, the Library's orphans alone when asked", async () => {
    const runs = real()
    try {
      const view = { ...NO_VIEW }
      const whole = present(await runs.order(HOME, view, null))
      expect(whole).toEqual(sortWhole(ctx, HOME, view, null))
      expect(whole.blocks.length).toBeGreaterThan(1)
      // Only the rows named, as the Library's orphans are.
      const only = [PERSON, PROJECT]
      const some = present(await runs.order(HOME, view, only))
      expect(some).toEqual(sortWhole(ctx, HOME, view, only))
      expect([...some.blocks].sort()).toEqual([...only].sort())
    } finally {
      runs.stop()
    }
  }, 60_000)

  it("reads a node's holders as the main process does", async () => {
    const runs = real()
    try {
      const thread = present(await runs.holders(PERSON))
      expect(thread).toEqual(holderColumns(ctx, PERSON))
      expect(thread.holders.length).toBeGreaterThan(0)
    } finally {
      runs.stop()
    }
  }, 60_000)

  it('opens the index again when it was built again under the same path', async () => {
    const runs = real()
    try {
      expect((await runs.run(TASKS, 50, null))?.map((m) => m.id)).not.toContain(STEP)
      // The index built again with one more task, in a new file under the old name.
      db.close()
      for (const suffix of ['', '-wal', '-shm']) rmSync(join(dir, DB_FILENAME) + suffix, { force: true })
      db = openDatabase(dir)
      loadWorkspace(db, SOURCE)
      ctx = { db, requestOrgSync: () => {} }
      addTag(ctx, STEP, 'task')
      runs.reopened()
      expect((await runs.run(TASKS, 50, null))?.map((m) => m.id)).toContain(STEP)
    } finally {
      runs.stop()
    }
  }, 60_000)
})

describe('a search thread that exits', () => {
  /** A thread whose first `dying` starts exit at once, and which answers every run with no matches after; each start is logged. */
  function threadThatDies(dying: number) {
    const worker = join(dir, 'worker.mjs')
    writeFileSync(
      worker,
      [
        "import { parentPort, workerData } from 'node:worker_threads'",
        "import { appendFileSync, readFileSync } from 'node:fs'",
        "const log = workerData.indexPath + '.starts'",
        "appendFileSync(log, 'start\\n')",
        `if (readFileSync(log, 'utf8').split('\\n').length - 1 <= ${String(dying)}) process.exit(3)`,
        "parentPort.on('message', (m) => parentPort.postMessage({ id: m.id, matches: [] }))",
      ].join('\n'),
    )
    const runs = startSearchRuns({ workerPath: worker, indexPath: join(dir, 'index') })
    const log = join(dir, 'index.starts')
    const starts = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').length - 1 : 0)
    return { runs, starts }
  }

  it('answers the run it was asked null, and starts again for the next', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { runs, starts } = threadThatDies(1)
    try {
      expect(await runs.run(TASKS, 10, null)).toBeNull()
      expect(await runs.run(TASKS, 10, null)).toEqual([])
      expect(starts()).toBe(2)
    } finally {
      runs.stop()
    }
  }, 60_000)

  it('starts again three times at most, then answers null with no thread', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { runs, starts } = threadThatDies(100)
    try {
      for (let ask = 0; ask < 8; ask++) expect(await runs.run(TASKS, 10, null)).toBeNull()
      expect(starts()).toBe(4)
      expect(await runs.order(HOME, { ...NO_VIEW }, null)).toBeNull()
      expect(await runs.holders(PERSON)).toBeNull()
      expect(await runs.days()).toBeNull()
    } finally {
      runs.stop()
    }
  }, 60_000)
})

describe('a run that comes back after writes landed', () => {
  /**
   * The kept results with a thread stand-in that reads the index as it
   * stands when asked, and answers once `land` has written more.
   */
  function keeperWith(land: () => void) {
    const changes = new ChangeSets(db)
    changes.install()
    const searches = new SearchKeeper({
      runs: async (filter, limit) => {
        const read = await here(filter, limit)
        land()
        const body = changes.drain()
        if (body !== null) searches.take(ctx, body)
        return read
      },
    })
    const kept: Ctx = { ...ctx, searches }
    const node = createBlock(ctx, 'Tasks', null, HOME, positionAfterLast(db, HOME)).block.id
    setBlockKind(ctx, node, 'search')
    const query: SearchQuery = { filter: TASKS }
    setSearchQuery(ctx, node, query)
    changes.drain()
    return { kept, node, query }
  }

  it('re-tests what the writes changed meanwhile', async () => {
    const { kept, node, query } = keeperWith(() => addTag(ctx, STEP, 'task'))
    const found = (await executeSearchQuery(kept, node, query)).map(r => r.block.id)
    expect(found).toContain(STEP)
    expect(found).toEqual((await executeSearchQuery(ctx, node, query)).map(r => r.block.id))
  })

  it('runs again when a field or a tag changed whole meanwhile', async () => {
    let calls = 0
    const { kept, node, query } = keeperWith(() => {
      if (calls++ === 0) updatePropertyDefinition(ctx, 'fb000000-0000-4000-a000-000000000001', { name: 'state' })
    })
    const found = (await executeSearchQuery(kept, node, query)).map(r => r.block.id)
    expect(calls).toBe(2)
    expect(found).toEqual((await executeSearchQuery(ctx, node, query)).map(r => r.block.id))
  })
})

describe("a window's search reads (EA15b part 11, E89)", () => {
  it('go one at a time, the main process let go between two, and read what a read reads', async () => {
    const node = createBlock(ctx, 'Tasks', null, HOME, positionAfterLast(db, HOME)).block.id
    setBlockKind(ctx, node, 'search')
    setSearchQuery(ctx, node, { filter: TASKS })
    const query = getSearchQuery(ctx, node)!
    addTag(ctx, STEP, 'task')
    const done: string[] = []
    // Asked together, as Home asks its search nodes in one round trip.
    const reads = ['a', 'b', 'c'].map((name) => readSearchResults(ctx, node, query).then(() => done.push(name)))
    // A turn of the event loop, taken again until they are done: how many were done at each.
    const seen: number[] = []
    await new Promise<void>((resolve) => {
      const tick = () => {
        seen.push(done.length)
        if (done.length < 3) setImmediate(tick)
        else resolve()
      }
      setImmediate(tick)
    })
    await Promise.all(reads)
    expect(done).toEqual(['a', 'b', 'c'])
    expect(seen).toEqual(expect.arrayContaining([1, 2]))
    const read = await readSearchResults(ctx, node, query)
    expect(read.map((r) => r.block.id)).toContain(STEP)
    expect(read).toEqual(await executeSearchQuery(ctx, node, query))
  })
})
