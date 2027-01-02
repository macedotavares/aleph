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
//
// Placing added a question to a save and to a delete: whose a node is
// (docs/plans/network-1-people.md, 1b.1, Cost). Their cases are below the
// guard's. A save runs in no transaction, and walks the index several times,
// so it keeps the answer for its own length (`oneSave`), as each step of a
// rename's catch-up does for its own. `delete_rendering` runs in a
// transaction of its own, which keeps it.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database, Statement } from 'better-sqlite3'
import { SHARED_BLOCK_ID, joinFolder, sharedFile, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present, type OutlineEdit, type OutlineOp, type PasteRowsRequest } from '@aleph/shared'
import { generateNKeysBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { setSharedRoom } from '../db/shared-rows.js'
import { DocumentReader } from '../document/reader.js'
import { BucketStore } from '../document/store.js'
import { seedBuckets, seedPlan } from '../document/translator.js'
import { loadWorkspace } from '../org-sync/load.js'
import { oneSave } from '../org-sync/home-place.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renderFolder } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { manifestChanges } from '../sharing/manifest.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getPlaceCount, getReferenceCount } from './block-reads.js'
import { batchPlaceCounts, shownPlaceCounts } from './clone-rule.js'
import { isClonePlacement, linkRowCloneOf, referenceParts } from './complete-rows.js'
import type { Ctx, WriteSteps } from './context.js'
import { getChildren } from './child-rows.js'
import { deleteRendering, deleteRenderings } from './delete-rendering.js'
import { getPinnedBlocks, pinBlock } from './favorites.js'
import { settleGraph } from './graph-kept.js'
import { applyOutlineEdit, outlineEditSteps } from './outline-edit.js'
import { getBlockReferences, getInverseRelations } from './references.js'
import { pasteRows, pasteRowsSteps } from './paste-rows.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { createPropertyDefinition } from './property-definitions.js'
import { asSharing } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'
import { addTagToBlocks, addTagToBlocksSteps, removeTagFromBlocks } from './tag-edits.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlocks, trashBlocks } from './trash.js'
import { getUnlinkedMentions } from './unlinked-mentions.js'
import { WriteLine, type WriteLineHooks } from './write-line.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const MINE = '019b5a10-0000-7000-8000-00000000a003'
const row = (n: number): string => `019b5a10-0000-7000-8000-${String(100_000 + n).padStart(12, '0')}`
const place = (n: number): string => `019b5a10-0000-7000-9000-${String(100_000 + n).padStart(12, '0')}`

const h = (lvl: number, title: string, id: string, made = STAMP) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${made}\n:UPDATED: ${STAMP}\n:END:\n`

/** When the `i`th row was made: in the first of `months` months of 2026, in turn, so its Library page falls in that month's file. */
const madeIn = (i: number, months: number): string => {
  const at = new Date(Date.UTC(2026, i % months, 15, 12))
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][at.getUTCDay()] ?? ''
  return `[${at.toISOString().slice(0, 10)} ${day} 12:00]`
}

/** `rows` rows under Home, made over `months` months, and a trip plan with one row beside them. */
const source = (rows: number, months = 1): string =>
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  Array.from({ length: rows }, (_, i) => h(3, `Row ${i + 1}`, row(i + 1), months === 1 ? STAMP : madeIn(i, months))).join('')

/** Every statement run while `counting`, and those among them that read the shared nodes' tables. */
let counting = false
let runs = 0
let asks = 0
/** Those that ask whether the workspace shares a node at all. */
let wholeAsks = 0
/** Those that name any of the shared nodes' tables, the rooms' one too, which says whose a node is. */
let named = 0
/** Those that read the blocks of the nodes someone else shared (`theirsBlocks`). */
let theirsReads = 0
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
        if (/\bshared_(blocks|nodes|rooms)\b/.test(this.source)) named++
        // One statement asks it with whether a node someone else shared is held (`../db/shared-rows.ts`, `readShared`).
        if (/\bEXISTS \(SELECT 1 FROM shared_blocks\)/.test(this.source)) wholeAsks++
        if (this.source.startsWith('SELECT node_id, node_id FROM shared_rooms WHERE theirs = 1')) theirsReads++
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

/** A workspace of `rows` rows made over `months` months; with `shares`, the trip plan is a shared node. */
function workspace(rows: number, shares: boolean, months = 1): Ctx {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-shared-guard-cost-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  open.push(db)
  countStatements(db)
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(source(rows, months), ZONE)).text, { zone: ZONE })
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

/**
 * What `run` asked of the shared nodes' tables: the statements that name one, those among them that are the one
 * combined question, and those that read the blocks of the nodes someone else shared.
 */
interface Asked {
  named: number
  whole: number
  theirs: number
}

async function asked(run: () => unknown): Promise<Asked> {
  named = 0
  wholeAsks = 0
  theirsReads = 0
  await counted(run)
  return { named, whole: wholeAsks, theirs: theirsReads }
}

/**
 * The save that follows `change`: the writer renders the folder, `change`
 * writes, and the render by file of what it wrote is counted, with the trash
 * file's render beside it in the one save, as `session/save.ts` makes them.
 */
async function saving(ctx: Ctx, change: () => unknown): Promise<Asked & { files: ReadonlyMap<string, unknown> }> {
  const writer = new OrgWriter(ctx.db)
  writer.install()
  try {
    writer.render()
    change()
    let files: ReadonlyMap<string, unknown> = new Map()
    const cost = await asked(() => {
      oneSave(ctx.db, () => {
        const out = writer.render()
        expect(out.full).toBeNull()
        files = out.files
        renderTrash(ctx.db, out.carries)
      })
    })
    return { ...cost, files }
  } finally {
    writer.uninstall()
  }
}

/** Each row's text written again, so the save renders the files that hold the rows. */
const revise = (ctx: Ctx, n: number): void => {
  for (const id of ids(n)) updateBlock(ctx, id, 'Revised', null)
}

/** The Library files among `files`, one a month. */
const libraryFiles = (files: ReadonlyMap<string, unknown>): number => [...files.keys()].filter((path) => path.startsWith('library/')).length

/** Rows whose Library pages are their homes, as a tag files them (`../services/library-filing.ts`). */
const tagged = (ctx: Ctx, n: number) => addTagToBlocks(ctx, 'ferry', ids(n))

/**
 * The steps of the catch-up a rename of the ferry's row leaves to `ctx`, whose first `n` rows have Library pages and
 * hold it in a field: what each asks of the shared nodes' tables, and the number of files it renders.
 */
async function catchingUp(ctx: Ctx, n: number): Promise<Array<Asked & { rendered: number }>> {
  tagged(ctx, n)
  const field = createPropertyDefinition(ctx, 'booking', 'free', false).id
  for (const id of ids(n)) addPropertyValue(ctx, { id: fieldRowId(id, field), blockId: id, propertyId: field }, 'Book the ferry', FERRY)
  const writer = new OrgWriter(ctx.db)
  writer.install()
  try {
    writer.render()
    updateBlock(ctx, FERRY, 'Book the night ferry', null)
    writer.render()
    const steps: Array<Asked & { rendered: number }> = []
    let rendered = 0
    for (;;) {
      const took: Array<ReturnType<OrgWriter['stepLabels']>> = []
      const cost = await asked(() => took.push(writer.stepLabels()))
      if (took[0] === null) return steps
      expect(took).toEqual(['rendered'])
      const now = writer.stepsBy.pages + writer.stepsBy.whole
      steps.push({ ...cost, rendered: now - rendered })
      rendered = now
    }
  } finally {
    writer.uninstall()
  }
}

describe('what placing costs a save', () => {
  it('a save that meets no block under the Library, Favorites or the Shared node asks nothing of the shared nodes', async () => {
    const ctx = workspace(100, false)
    const cost = await saving(ctx, () => {
      revise(ctx, 100)
    })
    expect(cost.named).toBe(0)
  }, 120_000)

  // The plan's Cost paragraph: one statement more. A save walks the index
  // several times, once for each file it renders and a few times besides, and
  // every walk takes the one answer the save read (`oneSave`).
  it.each([
    ['the Library', tagged],
    [
      'Favorites',
      (ctx: Ctx, n: number) => {
        for (const id of ids(n)) pinBlock(ctx, id)
      },
    ],
  ])(
    'a save that meets places in %s, in a workspace that shares nothing, asks the one combined question once, whatever the number of rows',
    async (_name, place) => {
      const cost = async (n: number) => {
        const ctx = workspace(n, false)
        place(ctx, n)
        const { files: _files, ...of } = await saving(ctx, () => {
          revise(ctx, n)
        })
        return of
      }
      const hundred = await cost(100)
      expect(hundred).toEqual({ named: 1, whole: 1, theirs: 0 })
      expect(await cost(1000)).toEqual(hundred)
    },
    120_000,
  )

  it('a save that renders seven Library files and the trash file, in a workspace that shares nothing, asks the one combined question once', async () => {
    const ctx = workspace(70, false, 7)
    tagged(ctx, 70)
    // A row in the Trash with a row of its own under it: the trash file's render asks whose that row is.
    const under: OutlineEdit = { ops: [{ ...present(making(1).ops[0]), parentId: row(1) } as OutlineOp] }
    applyOutlineEdit(ctx, under)
    trashBlocks(ctx, [row(1)])
    const cost = await saving(ctx, () => {
      revise(ctx, 70)
    })
    expect(libraryFiles(cost.files)).toBe(7)
    expect({ named: cost.named, whole: cost.whole }).toEqual({ named: 1, whole: 1 })
  }, 120_000)

  it("with someone else's node, a save reads its blocks once, whatever its number of files and walks", async () => {
    const cost = async (months: number) => {
      const ctx = workspace(70, true, months)
      setSharedRoom(ctx.db, TRIP, {
        room: 'cd'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-10-01T09:00:00.000Z',
        owner: null,
        theirs: true,
        stay: 1,
      })
      tagged(ctx, 70)
      return saving(ctx, () => {
        revise(ctx, 70)
        updateBlock(ctx, FERRY, 'Book the ferry early', null)
      })
    }
    const one = await cost(1)
    const seven = await cost(7)
    expect(libraryFiles(seven.files)).toBe(7)
    expect(one.theirs).toBe(1)
    expect(seven.theirs).toBe(1)
    expect(seven.named).toBe(one.named)
  }, 120_000)

  // A rename's catch-up renders its holders' files a step at a time, outside any save (`stepLabels`). The index can
  // change between two steps, so each step asks for itself, once for all the files it walks.
  it("each step of a rename's catch-up, in a workspace that shares nothing, asks the one combined question once", async () => {
    const steps = await catchingUp(workspace(70, false, 7), 70)
    expect(steps).toEqual([
      { named: 1, whole: 1, theirs: 0, rendered: 4 },
      { named: 1, whole: 1, theirs: 0, rendered: 3 },
    ])
  }, 120_000)

  it("with someone else's node, each step of a rename's catch-up reads its blocks once, whatever its number of files", async () => {
    const cost = async (months: number) => {
      const ctx = workspace(70, true, months)
      setSharedRoom(ctx.db, TRIP, {
        room: 'cd'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-10-01T09:00:00.000Z',
        owner: null,
        theirs: true,
        stay: 1,
      })
      return catchingUp(ctx, 70)
    }
    const seven = await cost(7)
    expect(seven.map((step) => step.rendered)).toEqual([4, 3])
    const [one] = await cost(1)
    expect(one).toMatchObject({ theirs: 1, rendered: 1 })
    for (const { rendered: _rendered, ...of } of seven) expect(of).toEqual({ named: present(one).named, whole: present(one).whole, theirs: 1 })
  }, 120_000)

  it('a save reads whose the nodes are again: a walk the writer keeps takes no answer from the save before', async () => {
    const ctx = workspace(100, true)
    tagged(ctx, 100)
    const writer = new OrgWriter(ctx.db)
    writer.install()
    try {
      writer.render()
      // The node's own file and Home's are rendered, and the writer keeps their walks, which read the node as this person's.
      revise(ctx, 100)
      updateBlock(ctx, FERRY, 'Book the ferry early', null)
      expect(writer.render().files.has(sharedFile(TRIP))).toBe(true)
      // Someone else's now, and taken out of Home: no file holds the node until the person places it again.
      setSharedRoom(ctx.db, TRIP, {
        room: 'cd'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-10-01T09:00:00.000Z',
        owner: null,
        theirs: true,
        stay: 1,
      })
      const home = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, HOME_BLOCK_ID) as string
      removePlacement(ctx, home)
      updateBlock(ctx, FERRY, 'Book the ferry today', null)
      const out = writer.render()
      expect(out.files.get(sharedFile(TRIP))).toBeNull()
      // Each file the save rendered reads as a render of the whole folder writes it.
      const whole = renderFolder(ctx.db).files
      for (const [path, text] of out.files) expect([path, text === null ? null : String(text)]).toEqual([path, whole.get(path) ?? null])
    } finally {
      writer.uninstall()
    }
  }, 120_000)

  it('a save that writes no shared/ file builds no manifest: no statement, and no name beside its files', async () => {
    const ctx = workspace(100, true)
    setSharedRoom(ctx.db, TRIP, {
      room: 'ab'.repeat(32),
      relay: 'wss://relay.example',
      openedAt: '2026-10-01T09:00:00.000Z',
      owner: null,
      theirs: false,
      stay: 0,
    })
    // A folder that holds no manifest yet.
    const folder = mkdtempSync(join(tmpdir(), 'aleph-shared-manifest-cost-'))
    dirs.push(folder)
    const built = async (id: string) => {
      const { files } = await saving(ctx, () => updateBlock(ctx, id, 'Revised', null))
      let beside: ReadonlyMap<string, string | null> = new Map()
      const cost = await counted(() => {
        beside = manifestChanges(ctx.db, folder, files)
      })
      return { shared: files.has(sharedFile(TRIP)), runs: cost.runs, manifests: [...beside.keys()] }
    }
    expect(await built(row(1))).toEqual({ shared: false, runs: 0, manifests: [] })
    // A row of the shared node does write its file, and the manifest with it.
    expect(await built(FERRY)).toEqual({ shared: true, runs: 1, manifests: [`.aleph/shared/${TRIP}.json`] })
  }, 120_000)
})

describe('what placing costs a delete, in a workspace that shares nothing', () => {
  // The plan's Cost paragraph says no new statement. `delete_rendering` runs
  // in a transaction of its own, as a selection's Delete does, so the guard
  // and the Library's rule ask the one combined question once between them:
  // fewer statements than before placing, when each of their questions read.
  it.each([
    ['a last place, which sends the node to the Trash', false],
    ['one of two places, which takes the place away', true],
  ])(
    'delete_rendering of %s reads the shared tables by the one combined question alone, once',
    async (_name, twice) => {
      const cost = async (alone: boolean) => {
        const ctx = workspace(100, false)
        if (twice) createPlacement(ctx, row(2), row(1), positionAfterLast(ctx.db, row(1)))
        const place = present(placements(ctx, 2)[1])
        let kind = ''
        const run = () => {
          kind = deleteRendering(ctx, place).kind
        }
        const of = await asked(alone ? run : ctx.db.transaction(run))
        return { ...of, kind }
      }
      const kind = twice ? 'detached' : 'trashed'
      expect(await cost(true)).toEqual({ named: 1, whole: 1, theirs: 0, kind })
      expect(await cost(false)).toEqual({ named: 1, whole: 1, theirs: 0, kind })
    },
    120_000,
  )
})

describe('what placing costs a read, and a member’s delete', () => {
  it('in a workspace that shares nothing, the pinned rows and the Shared node’s rows ask the one combined question once, and Home’s rows ask nothing', async () => {
    const ctx = workspace(100, false)
    for (const id of ids(3)) pinBlock(ctx, id)
    expect(await asked(() => getPinnedBlocks(ctx))).toEqual({ named: 1, whole: 1, theirs: 0 })
    expect(await asked(() => getChildren(ctx, SHARED_BLOCK_ID))).toEqual({ named: 1, whole: 1, theirs: 0 })
    expect(await asked(() => getChildren(ctx, HOME_BLOCK_ID))).toEqual({ named: 0, whole: 0, theirs: 0 })
  }, 120_000)

  it('in a workspace that shares nothing, a node’s References and its counts ask the shared tables nothing', async () => {
    const ctx = workspace(100, false)
    updateBlock(ctx, row(2), `Row 2, see [[id:${row(1)}][Row 1]]`, null)
    for (const read of [
      () => getBlockReferences(ctx, row(1), 50, 0, 50, 0, 50, 0, HOME_BLOCK_ID),
      () => getInverseRelations(ctx, row(1)),
      () => getUnlinkedMentions(ctx, row(1), 50, 0),
      () => getReferenceCount(ctx, row(1)),
      () => referenceParts(ctx, row(1)),
    ]) {
      expect(await asked(read)).toEqual({ named: 0, whole: 0, theirs: 0 })
    }
  }, 120_000)

  it('in a workspace that shares nothing, the clone marks and the places rows show run as many statements as the count of every place', async () => {
    const ctx = workspace(100, false)
    createPlacement(ctx, row(1), FERRY, positionAfterLast(ctx.db, FERRY))
    const [placement] = placements(ctx, 1)
    for (const read of [() => getPlaceCount(ctx, row(1)), () => isClonePlacement(ctx, present(placement)), () => linkRowCloneOf(ctx, row(2), row(1))]) {
      expect(await asked(read)).toEqual({ named: 0, whole: 0, theirs: 0 })
    }
    for (const n of [1, 100]) {
      const every = await counted(() => batchPlaceCounts(ctx, ids(n)))
      const shown = await counted(() => shownPlaceCounts(ctx, ids(n)))
      expect(shown).toEqual(every)
      // What `batchPlaceCounts` runs by itself: the log of counts asked, the kept places, and the older rule's nodes.
      expect(every.runs).toBe(3)
    }
  }, 120_000)

  it('delete_rendering of a member’s last place reads as many statements for a node of 100 rows as for one of 1,000', async () => {
    /** The statements of the Delete that takes the node out of the outline, the node holding `rows` rows. */
    const cost = async (rows: number) => {
      const ctx = workspace(0, false)
      for (const [i, position] of generateNKeysBetween(null, null, rows).entries()) {
        createBlock(ctx, `Row ${i + 1}`, null, FERRY, position, { id: row(i + 1) })
      }
      moveHomeToShared(ctx, TRIP, {
        room: 'ab'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-10-01T09:00:00.000Z',
        owner: null,
        theirs: true,
        stay: 1,
      })
      ctx.db
        .prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, 'edit', 'open') ON CONFLICT(node_id) DO UPDATE SET role = excluded.role")
        .run(TRIP)
      const last = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, HOME_BLOCK_ID) as string
      let answer: unknown
      const of = await counted(() => {
        answer = deleteRendering(ctx, last)
      })
      expect(answer).toMatchObject({ kind: 'detached', outOfOutline: true })
      return of
    }
    expect(await cost(1000)).toEqual(await cost(100))
  }, 120_000)
})

describe("what leaving out an unplaced node costs the Graph's settle (docs/plans/network-1-people.md, 1b.3)", () => {
  // These are the numbers read before step 4. Step 4 reads the nodes someone
  // else shared in the settle's one read of its log, which made `named` 1
  // where it was 0 and left `runs` as it was.
  it.each([
    ['shares nothing', false, 46],
    ['shares a node of its own', true, 46],
  ])(
    'a settle after a link typed, in a workspace that %s, runs the statements it ran before',
    async (_name, shares, expected) => {
      const ctx = workspace(100, shares)
      settleGraph(ctx.db)
      updateBlock(ctx, row(1), `Row 1, see [[id:${row(2)}][Row 2]]`, null)
      const of = await asked(() => {
        settleGraph(ctx.db)
      })
      expect({ ...of, runs }).toEqual({ named: 1, whole: 0, theirs: 0, runs: expected })
    },
    120_000,
  )

  it("with someone else's node left out, a settle after a link typed in a row of the person's runs as many statements for a node of 1,000 rows as for one of 100", async () => {
    /** The statements of that settle, the node someone else shared holding `rows` rows. */
    const cost = async (rows: number) => {
      const ctx = workspace(0, false)
      for (const [i, position] of generateNKeysBetween(null, null, rows).entries()) {
        createBlock(ctx, `Row ${i + 1}`, null, FERRY, position, { id: row(i + 1) })
      }
      createBlock(ctx, 'Mine', null, HOME_BLOCK_ID, 'zz', { id: MINE })
      moveHomeToShared(ctx, TRIP, {
        room: 'ab'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-10-01T09:00:00.000Z',
        owner: null,
        theirs: true,
        stay: 1,
      })
      removePlacement(ctx, ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, HOME_BLOCK_ID) as string)
      settleGraph(ctx.db)
      updateBlock(ctx, MINE, `Mine, see [[id:${row(1)}][Row 1]]`, null)
      return counted(() => {
        settleGraph(ctx.db)
      })
    }
    expect(await cost(1000)).toEqual(await cost(100))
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
