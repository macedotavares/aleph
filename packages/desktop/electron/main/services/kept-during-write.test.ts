// The kept searches and lists through a large write of your own, with the
// search thread as it is (EA15b part 3, docs/plans/ea15-the-budgets.md,
// decision 10): the thread reads the index through a connection of its own,
// which sees committed rows alone. A whole run out when the write begins
// stands, since what the slices change is re-tested once it is back. One
// that would start in the middle of the write, a run made to run again
// among them, would read the index from before the write and miss the
// slices already made: the keepers hold it back until the write ends
// (`hold`, `unhold`). After the commit, what is kept equals a whole run. So
// do a node's kept holders (EA15b part 9), and a page's kept Unlinked
// mentions (EA15b part 10).
//
// The thread here is a second, read-only connection to the same file, read
// when a run is asked for and answered when the test lets it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { generateKeyBetween, generateNKeysBetween, newBlockId, present, type BlockView, type ChildrenWindowRead, type FilterNode, type OutlineEdit, type OutlineOp, type SearchQuery } from '@aleph/shared'
import { HOME, SOURCE, STATUS, TODO } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { registerQueryFunctions } from '../db/query-functions.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { readHolders } from './holders.js'
import { HolderKeeper, holderColumns, type HolderColumns } from './holders-kept.js'
import { UnlinkedKeeper, unlinkedColumns, type UnlinkedColumns } from './unlinked-kept.js'
import { readUnlinked, unlinkedRule } from './unlinked-mentions.js'
import { fieldRowId } from './tag-fields.js'
import { setTagFieldSetting } from './tag-field-settings.js'
import { movePlacement } from './placement-edits.js'
import type { Ctx, WriteSteps } from './context.js'
import { ListKeeper, sortWhole, type OrderColumns } from './list-kept.js'
import { readChildrenWindows, readListWindows } from './list-window.js'
import { outlineEditSteps } from './outline-edit.js'
import { positionAfterLast } from './positions.js'
import { compileQuery, matchBlocks, setBlockKind, type SearchMatch } from './search.js'
import { setSearchQuery } from './search-queries.js'
import { SearchKeeper, type WholeRuns } from './search-kept.js'
import { TrashHeldWatch } from './trash-held.js'
import { setBlockView } from './views.js'
import { WriteLine } from './write-line.js'

let dir: string
let db: Db
/** The search thread's connection: read-only, its own, so it sees what is committed. */
let thread: Db

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-kept-during-write-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  thread = new Database(join(dir, DB_FILENAME), { readonly: true, fileMustExist: true })
  registerQueryFunctions(thread)
})

afterEach(() => {
  thread.close()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))

/** Answers the test lets go: each run on the thread reads when it is asked for, and answers when released. */
function gate() {
  const waiting: Array<() => void> = []
  const asked: Array<{ inTransaction: boolean }> = []
  return {
    asked,
    /** `read` now, on the thread's connection; its answer once released. */
    later<T>(read: () => T): Promise<T> {
      asked.push({ inTransaction: db.inTransaction })
      const answer = read()
      return new Promise<T>((resolve) => waiting.push(() => { resolve(answer) }))
    },
    release(): void {
      for (const go of waiting.splice(0)) go()
    },
  }
}

/** `n` rows made under `parentId` at its end, as a paste at the key makes them. */
function making(parentId: string, n: number): OutlineEdit {
  const at = Date.now()
  const ops: OutlineOp[] = generateNKeysBetween(positionAfterLast(db, parentId), null, n).map((position, i) => ({
    kind: 'create',
    blockId: newBlockId(at + i),
    placementId: randomUUID(),
    parentId,
    position,
    content: `pasted row ${i + 1}`,
    at,
    task: null,
  }))
  return { ops }
}

/**
 * A large write through a line, a slice a step, as a session runs it: the
 * keepers held from its begin to its end, and each slice's change set taken.
 * `at` hears each slice's number, for the test to let the thread answer.
 */
function largeWrite<T>(steps: WriteSteps<T>, session: { hold(): void; unhold(): void; take(): void }, at: (slice: number) => void): Promise<T> {
  let slice = 0
  const line = new WriteLine(
    {
      ready: () => true,
      begin: () => { session.hold() },
      end: () => { session.unhold() },
      changed: () => {
        session.take()
        at(++slice)
      },
      progress: () => {},
    },
    { sliceMs: 0 },
  )
  return line.long(db, steps, (fn) => fn())
}

describe('a whole run on the search thread, through a large write', () => {
  it("a search node's run made to run again in the middle of the write starts once it commits, and what is kept equals a whole run", async () => {
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const answers = gate()
    // As `search-worker.ts` runs one, on its own connection.
    const searches = new SearchKeeper({ runs: threadRuns(answers) })
    const whole: Ctx = { db, requestOrgSync: () => { trashHeld.settle() } }
    const ctx: Ctx = { ...whole, searches }
    // Every row under Home whose text says "pasted": it reads past its rows, so rows placed under Home run it again.
    const filter: FilterNode = { kind: 'all', children: [{ kind: 'relation', relation: 'descendant-of', target: HOME }, { kind: 'text', text: 'pasted' }] }
    const query: SearchQuery = { filter }
    const node = createBlock(ctx, 'Pasted rows', null, HOME, positionAfterLast(db, HOME)).block.id
    setBlockKind(ctx, node, 'search')
    setSearchQuery(ctx, node, query)
    changes.drain()

    // A window asks for the node's results: the run is out on the thread, reading the index as it is, with no pasted row.
    const asked = searches.ids(ctx, node, query)
    await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }])

    // A paste of 30 rows under Home, in slices. The run answers after the tenth slice, by when a slice has told it to run again.
    const written = largeWrite(
      outlineEditSteps(ctx, making(HOME, 30)),
      {
        hold: () => { searches.hold() },
        unhold: () => { searches.unhold() },
        take: () => {
          const body = changes.drain()
          if (body !== null) searches.take(ctx, body)
        },
      },
      (slice) => {
        // Whatever the thread was asked by then answers: the first run, and a second had one started mid-write.
        if (slice === 10 || slice === 20) answers.release()
      },
    )
    await written
    // The run again started once the write committed, and reads all of it.
    for (let i = 0; i < 20 && answers.asked.length < 2; i++) await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }, { inTransaction: false }])
    answers.release()
    const kept = await asked
    const run = await new SearchKeeper().ids(whole, node, query)
    expect(run).toHaveLength(30)
    expect(kept).toEqual(run)
    // And kept: the next ask reads it with no run.
    expect(await searches.ids(ctx, node, query)).toEqual(run)
    expect(answers.asked).toHaveLength(2)
  })

  it("a long list's sort made to run again in the middle of the write starts once it commits, and the list reads as sorted whole", async () => {
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const answers = gate()
    const lists = new ListKeeper({
      from: 0,
      // As `search-worker.ts` sorts one, on its own connection.
      orders: (parentId, view, only) => answers.later((): OrderColumns | null => sortWhole({ db: thread, requestOrgSync: () => {} }, parentId, view, only)),
    })
    const whole: Ctx = { db, requestOrgSync: () => { trashHeld.settle() } }
    const ctx: Ctx = { ...whole, lists }
    // A list of 12 rows, sorted by a field with fixed options: an option moved among them sorts it again.
    const list = createBlock(ctx, 'A long list', null, HOME, positionAfterLast(db, HOME)).block.id
    let key: string | null = null
    for (let i = 0; i < 12; i++) createBlock(ctx, `row ${(i * 7) % 12}`, null, list, (key = generateKeyBetween(key, null)))
    const view: BlockView = { sort: { by: 'field', propertyId: STATUS, desc: false }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false }
    setBlockView(ctx, list, view)
    changes.drain()
    const window: ChildrenWindowRead = { parentId: list, at: { index: 0 }, count: 500 }

    // A window reads the list: its sort is out on the thread, reading the list as it is.
    const first = readListWindows(ctx, [window])
    await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }])

    // A large write: ten rows made in the list, an option moved to the end of its list, ten more rows.
    const edit = making(list, 20)
    const option = db.prepare('SELECT id, parent_id FROM placements WHERE block_id = ?').get(TODO) as { id: string; parent_id: string }
    const steps: WriteSteps<void> = {
      kind: 'add',
      total: 21,
      steps: (function* (): Generator<number, void, void> {
        const rows = outlineEditSteps(ctx, edit).steps
        for (let done = 1; done <= 21; done++) {
          if (done === 11) movePlacement(ctx, option.id, option.parent_id, positionAfterLast(db, option.parent_id))
          else rows.next()
          yield done
        }
        rows.next()
      })(),
    }
    await largeWrite(
      steps,
      {
        hold: () => { lists.hold() },
        unhold: () => { lists.unhold() },
        take: () => {
          const body = changes.drain()
          if (body !== null) lists.take(ctx, body)
        },
      },
      (slice) => {
        if (slice === 14 || slice === 18) answers.release()
      },
    )
    for (let i = 0; i < 20 && answers.asked.length < 2; i++) await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }, { inTransaction: false }])
    answers.release()
    await first
    expect(present(readChildrenWindows(whole, [window])[0]).rows).toHaveLength(32)
    expect(await readListWindows(ctx, [window])).toEqual(readChildrenWindows(whole, [window]))
  })
})

describe("a node's holders on the search thread, through a large write (EA15b part 9)", () => {
  it('a node’s holders sorted again in the middle of the write start once it commits, and the list equals a whole read', async () => {
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const answers = gate()
    const holders = new HolderKeeper({
      from: 0,
      // As `search-worker.ts` reads them, on its own connection.
      build: (nodeId) => answers.later((): HolderColumns | null => holderColumns({ db: thread, requestOrgSync: () => {} }, nodeId)),
    })
    const whole: Ctx = { db, requestOrgSync: () => { trashHeld.settle() } }
    const ctx: Ctx = { ...whole, holders }
    changes.drain()

    // A window asks for Todo's holders: the sort is out on the thread, reading them as they are.
    const first = holders.ready(ctx, TODO)
    await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }])

    // A large write: rows made with a status naming Todo, and in its middle a
    // tag's heading for the field set, which lets the sort go: it sorts again.
    const steps: WriteSteps<void> = {
      kind: 'add',
      total: 21,
      steps: (function* (): Generator<number, void, void> {
        for (let done = 1; done <= 21; done++) {
          if (done === 11) setTagFieldSetting(ctx, STATUS, 'task', { inverseName: 'Tasks on it' })
          else {
            const row = createBlock(ctx, `task ${done}`, null, HOME, positionAfterLast(db, HOME)).block.id
            addPropertyValue(ctx, { id: fieldRowId(row, STATUS), blockId: row, propertyId: STATUS }, 'Todo', TODO)
          }
          yield done
        }
      })(),
    }
    await largeWrite(
      steps,
      {
        hold: () => { holders.hold() },
        unhold: () => { holders.unhold() },
        take: () => {
          const body = changes.drain()
          if (body !== null) holders.take(ctx, body, body.followers ?? [])
        },
      },
      (slice) => {
        if (slice === 14 || slice === 18) answers.release()
      },
    )
    for (let i = 0; i < 20 && answers.asked.length < 2; i++) await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }, { inTransaction: false }])
    answers.release()
    expect(await first).toBe(true)
    const fresh = readHolders(whole, TODO)
    expect(fresh.filter((e) => e.section === 'Tasks on it').length + fresh.filter((e) => e.section === null).length).toBe(fresh.length)
    expect(fresh.length).toBeGreaterThanOrEqual(21)
    expect(holders.keptOf(TODO)).toEqual(fresh)
  })
})

describe("a page's Unlinked mentions on the search thread, through a large write (EA15b part 10)", () => {
  it('a page renamed in the middle of the write reads its list again once it commits, and the list equals a whole read', async () => {
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const answers = gate()
    const unlinked = new UnlinkedKeeper({
      from: 0,
      // As `search-worker.ts` reads them, on its own connection.
      build: (pageId, rule) => answers.later((): UnlinkedColumns | null => unlinkedColumns({ db: thread, requestOrgSync: () => {} }, pageId, rule)),
    })
    const whole: Ctx = { db, requestOrgSync: () => { trashHeld.settle() } }
    const ctx: Ctx = { ...whole, unlinked }
    const page = createBlock(ctx, 'Porto', null, HOME, positionAfterLast(db, HOME)).block.id
    createBlock(ctx, 'went to Porto', null, HOME, positionAfterLast(db, HOME))
    changes.drain()

    // A page's list is asked for: the read is out on the thread.
    const first = unlinked.ready(ctx, page)
    await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }])

    // A large write: rows saying the page's name and another, and in its
    // middle the page renamed, which lets the read go: it reads again.
    const steps: WriteSteps<void> = {
      kind: 'add',
      total: 21,
      steps: (function* (): Generator<number, void, void> {
        for (let done = 1; done <= 21; done++) {
          if (done === 11) updateBlock(ctx, page, 'Lisboa', null)
          else createBlock(ctx, `${done % 2 === 0 ? 'Porto' : 'Lisboa'} trip ${done}`, null, HOME, positionAfterLast(db, HOME))
          yield done
        }
      })(),
    }
    await largeWrite(
      steps,
      {
        hold: () => { unlinked.hold() },
        unhold: () => { unlinked.unhold() },
        take: () => {
          const body = changes.drain()
          if (body !== null) unlinked.take(ctx, body)
        },
      },
      (slice) => {
        if (slice === 14 || slice === 18) answers.release()
      },
    )
    for (let i = 0; i < 20 && answers.asked.length < 2; i++) await turn()
    expect(answers.asked).toEqual([{ inTransaction: false }, { inTransaction: false }])
    answers.release()
    expect(await first).toBe(true)
    const fresh = readUnlinked(whole, page, present(unlinkedRule(whole, page)))
    expect(fresh).toHaveLength(10)
    expect(unlinked.keptOf(page)).toEqual(fresh)
  })
})

/** A whole run as `search-worker.ts` makes it, on the thread's connection, answered when the test lets it. */
function threadRuns(answers: ReturnType<typeof gate>): WholeRuns {
  return async (filter, limit, meaning): Promise<SearchMatch[] | null> => {
    const on: Ctx = { db: thread, requestOrgSync: () => {} }
    const compiled = await compileQuery(on, filter, { meaning })
    return answers.later(() => (compiled === null ? [] : matchBlocks(on, compiled, new Set(), limit, { kept: true })))
  }
}
