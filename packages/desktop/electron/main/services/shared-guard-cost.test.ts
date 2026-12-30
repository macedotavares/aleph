// What the shared node's guard costs a write (docs/plans/shared-node.md,
// D41; the budgets, docs/plans/ea15-the-budgets.md). The guard stands in
// front of every service a gesture reaches, and a selection's write calls a
// one-row service for each of its rows. Asking the index at every call cost a
// statement a row: 424 for a tag deleted from the rows that carry it, a
// thousand for a paste, against a slack of 30 statements or 1% of a ceiling.
//
// So a transaction asks once (`../db/shared-rows.ts`). Each write below runs
// twice on twin workspaces, once as it is and once with the guard lifted
// (`asSharing`), which is the write as it ran before the guard was there. A
// workspace that shares nothing may run one statement more, whatever the
// write's size. One that shares a node runs as many more for a thousand rows
// as for a hundred.
//
// A write that makes a row, sends one to the Trash or brings one back asks
// the same question with the guard lifted too, since the row may join a
// shared node or leave one in that write (`settleSharedAt`, SN2). Its twin
// then runs the one statement as well, and the two run the same number. Each
// still asks once, which is what the count of asks holds.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database, Statement } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present, type OutlineEdit, type OutlineOp, type PasteRowsRequest } from '@aleph/shared'
import { generateNKeysBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { DocumentReader } from '../document/reader.js'
import { BucketStore } from '../document/store.js'
import { seedBuckets, seedPlan } from '../document/translator.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx, WriteSteps } from './context.js'
import { deleteRenderings } from './delete-rendering.js'
import { applyOutlineEdit, outlineEditSteps } from './outline-edit.js'
import { pasteRows, pasteRowsSteps } from './paste-rows.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { addTagToBlocks, addTagToBlocksSteps, removeTagFromBlocks } from './tag-edits.js'
import { restoreBlocks, trashBlocks } from './trash.js'
import { WriteLine, type WriteLineHooks } from './write-line.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const row = (n: number): string => `019b5a10-0000-7000-8000-${String(100_000 + n).padStart(12, '0')}`
const place = (n: number): string => `019b5a10-0000-7000-9000-${String(100_000 + n).padStart(12, '0')}`

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** `rows` rows under Home, and a trip plan with one row beside them. */
const source = (rows: number): string =>
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  Array.from({ length: rows }, (_, i) => h(3, `Row ${i + 1}`, row(i + 1))).join('')

/** Every statement run while `counting`, and those among them that read the shared nodes' tables. */
let counting = false
let runs = 0
let asks = 0
/** Those that ask whether the workspace shares a node at all. */
let wholeAsks = 0
let patched = false

function countStatements(db: Database): void {
  if (patched) return
  patched = true
  const proto = Object.getPrototypeOf(db.prepare('SELECT 1')) as Record<string, (...args: unknown[]) => unknown>
  for (const method of ['run', 'get', 'all', 'iterate']) {
    const original = present(proto[method])
    proto[method] = function (this: Statement, ...args: unknown[]) {
      if (counting) {
        runs++
        if (/\bshared_(blocks|nodes)\b/.test(this.source)) asks++
        // One statement asks it with whether a node someone else shared is held (`../db/shared-rows.ts`, `readShared`).
        if (/\bEXISTS \(SELECT 1 FROM shared_blocks\)/.test(this.source)) wholeAsks++
      }
      return original.apply(this, args)
    }
  }
}

const dirs: string[] = []
const open: Database[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A workspace of `rows` rows; with `shares`, the trip plan is a shared node. */
function workspace(rows: number, shares: boolean): Ctx {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-shared-guard-cost-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  open.push(db)
  countStatements(db)
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(source(rows), ZONE)).text, { zone: ZONE })
  if (shares) moveHomeToShared(ctx, TRIP)
  return ctx
}

interface Cost {
  runs: number
  asks: number
}

async function counted(run: () => unknown): Promise<Cost> {
  runs = 0
  asks = 0
  counting = true
  try {
    await run()
  } finally {
    counting = false
  }
  return { runs, asks }
}

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => row(i + 1))
const placements = (ctx: Ctx, n: number): string[] =>
  ctx.db
    .prepare(`SELECT id FROM placements WHERE parent_id = ? AND block_id IN (SELECT value FROM json_each(?)) ORDER BY position`)
    .pluck()
    .all(HOME_BLOCK_ID, JSON.stringify(ids(n))) as string[]

/** `n` rows made under Home, as an edit of `n` creates. */
function making(n: number): OutlineEdit {
  const at = Date.parse('2026-10-01T09:00:00Z')
  const ops: OutlineOp[] = generateNKeysBetween('a5', null, n).map((position, i) => ({
    kind: 'create',
    blockId: row(500_000 + i),
    placementId: place(500_000 + i),
    position,
    parentId: HOME_BLOCK_ID,
    content: `made row ${i + 1}`,
    at,
    task: null,
  }))
  return { ops }
}

/** `n` lines of plain text pasted at the end of Home. */
const pasting = (n: number): PasteRowsRequest => ({
  target: { kind: 'end', parentId: HOME_BLOCK_ID },
  payload: null,
  text: Array.from({ length: n }, (_, i) => `pasted row ${i + 1}`).join('\n'),
})

const hooks: WriteLineHooks = { ready: () => true, begin: () => {}, end: () => {}, changed: () => {}, progress: () => {} }
/** Wraps each slice of a write on the line: the twin's lifts the guard for it. */
type Wrap = <R>(fn: () => R) => R
const plain: Wrap = (fn) => fn()
/** A write's steps on the session's write line, a slice a task, in the one transaction it holds open. */
const sliced = <T>(ctx: Ctx, steps: WriteSteps<T>, wrap: Wrap): Promise<T> => new WriteLine(hooks, { sliceMs: 0 }).long(ctx.db, steps, wrap)

/** The writes whose size a selection sets, each over the first `n` rows under Home. */
type Write = (ctx: Ctx, n: number, wrap: Wrap) => unknown
const WRITES: Array<[name: string, run: Write]> = [
  ['a tag added to a selection', (ctx, n) => addTagToBlocks(ctx, 'ferry', ids(n))],
  ['a tag added to a selection, in slices', (ctx, n, wrap) => sliced(ctx, addTagToBlocksSteps(ctx, 'ferry', ids(n)), wrap)],
  [
    'a tag taken off a selection',
    (ctx, n) => {
      counting = false
      addTagToBlocks(ctx, 'ferry', ids(n))
      counting = true
      removeTagFromBlocks(ctx, 'ferry', ids(n))
    },
  ],
  [
    'a selection sent to the Trash',
    (ctx, n) => {
      trashBlocks(ctx, ids(n))
    },
  ],
  [
    'a selection back from the Trash',
    (ctx, n) => {
      counting = false
      trashBlocks(ctx, ids(n))
      counting = true
      restoreBlocks(ctx, ids(n))
    },
  ],
  ['a selection deleted', (ctx, n) => deleteRenderings(ctx, placements(ctx, n))],
  ['rows pasted', (ctx, n) => pasteRows(ctx, pasting(n))],
  ['rows pasted, in slices', (ctx, n, wrap) => sliced(ctx, pasteRowsSteps(ctx, pasting(n)), wrap)],
  ['rows made by one edit', (ctx, n) => applyOutlineEdit(ctx, making(n))],
  ['rows made by one edit, in slices', (ctx, n, wrap) => sliced(ctx, outlineEditSteps(ctx, making(n)), wrap)],
]

/** What the guard adds to `run` over `n` rows: the statements of the write as it is, less those of its twin with the guard lifted. */
async function added(run: Write, n: number, shares: boolean): Promise<{ more: number; asks: number }> {
  const guarded = workspace(n, shares)
  const as = await counted(() => run(guarded, n, plain))
  const lifted = workspace(n, shares)
  const lift: Wrap = (fn) => asSharing(lifted.db, fn)
  const before = await counted(() => lift(() => run(lifted, n, lift)))
  return { more: as.runs - before.runs, asks: as.asks }
}

/** A row back from the Trash is checked by its places, which are read as they stand at its turn: one read a row, in a workspace that shares. */
const BY_PLACE = 'a selection back from the Trash'

describe('what the guard of a shared node costs a write', () => {
  it.each(WRITES)(
    '%s: a thousand rows in a workspace that shares nothing run one statement more at most',
    async (_name, run) => {
      const cost = await added(run, 1000, false)
      expect(cost.asks).toBe(1)
      expect([0, 1]).toContain(cost.more)
    },
    120_000,
  )

  it.each(WRITES.filter(([name]) => name !== BY_PLACE))(
    '%s: in a workspace that shares a node, a thousand rows run as many statements more as a hundred',
    async (_name, run) => {
      const hundred = await added(run, 100, true)
      const thousand = await added(run, 1000, true)
      expect(thousand).toEqual(hundred)
      expect(thousand.more).toBeLessThanOrEqual(3)
    },
    120_000,
  )

  it(`${BY_PLACE}: in a workspace that shares a node, each row's places are read once, and the table as often as for a hundred rows`, async () => {
    const run = present(WRITES.find(([name]) => name === BY_PLACE))[1]
    const hundred = await added(run, 100, true)
    const thousand = await added(run, 1000, true)
    expect(thousand.asks).toBe(hundred.asks)
    expect(thousand.more - hundred.more).toBe(900)
  }, 120_000)
})

// What a transaction keeps of `shared_blocks` stands until the table is
// written, and the table's writer says when (`forgetShared`). A second writer
// that didn't would leave a transaction answering from before its write.
describe('the shared blocks table', () => {
  it('is written by one file, which drops what a transaction kept of it', () => {
    const main = join(import.meta.dirname, '..')
    const writes = /\b(INSERT\s+(OR\s+\w+\s+)?INTO|REPLACE\s+INTO|DELETE\s+FROM|UPDATE)\s+(main\.)?shared_blocks\b/i
    const writers = (readdirSync(main, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .filter((file) => writes.test(readFileSync(join(main, file), 'utf8')))
      .map((file) => file.replaceAll('\\', '/'))
    expect(writers).toEqual(['org-sync/shared-blocks.ts'])
    expect(readFileSync(join(main, 'org-sync/shared-blocks.ts'), 'utf8')).toContain('forgetShared(db)')
  })
})

// The document's reader asks the same question of every block it reads
// (`../document/reader.ts`). The seed reads the whole index a bucket at a
// time, one bucket a read, so asking once a read cost a statement a bucket:
// 3,729 at an open of the budgets' small workspace, past its ceiling. The
// seed's plan asks once, and every bucket reads with its answer.
describe("the document's seed", () => {
  /** The seed of a workspace of 2,000 rows, a bucket a read, as the document's seed step takes them. */
  async function seeding(shares: boolean): Promise<Cost & { whole: number }> {
    const ctx = workspace(2000, shares)
    const dir = mkdtempSync(join(tmpdir(), 'aleph-shared-seed-cost-'))
    dirs.push(dir)
    const store = new BucketStore(join(dir, 'document.db'), 7n)
    try {
      const reader = new DocumentReader(ctx.db)
      let buckets = 0
      wholeAsks = 0
      const cost = await counted(() => {
        const plan = seedPlan(ctx.db, reader, store.n)
        buckets = plan.buckets.length
        for (const b of plan.buckets) seedBuckets(ctx.db, reader, store, 7n, [b], plan)
      })
      expect(buckets).toBeGreaterThan(1000)
      return { ...cost, whole: wholeAsks }
    } finally {
      store.close()
    }
  }

  it('in a workspace that shares nothing, asks the table once, whatever its number of buckets', async () => {
    const cost = await seeding(false)
    expect(cost.whole).toBe(1)
    expect(cost.asks).toBe(1)
  }, 120_000)

  it('in a workspace that shares a node, asks once whether it shares one, and then of each block it reads', async () => {
    const cost = await seeding(true)
    expect(cost.whole).toBe(1)
  }, 120_000)
})
