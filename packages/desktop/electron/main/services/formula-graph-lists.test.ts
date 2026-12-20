// The lists a formula reads from the graph (FX6,
// docs/plans/fx6-nodes-and-lists.md D13, D14, D18, D19,
// `formula-graph-lists.ts`), over an invented pottery studio: a Kiln that a
// row mentions, three rows hold in a property (naming it, mentioning it in a
// value's own text, and through a property with an inverse name) and a code
// block links to; and Orders, three levels deep.
//
// What is held: the nodes that name a node are the ones References lists,
// and its places the ones `node-places.ts` reads; a referrer in the Trash
// leaves and returns; a code block's link is no reference; the nodes under a
// node come in the outline's order, a clone at its first meeting, a trashed
// subtree left out; each rule of D19 reads the list again, and a change set
// naming none of a list runs no statement; over a seeded walk of writes every
// kept list equals a read from scratch, with ids sharing hashes too; the
// search thread's read equals the main process's.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'
import {
  CODE_KIND,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  formatOrgLink,
  formulaSourceKey,
} from '@aleph/shared'
import { counted } from '../../../test-support/counted.js'
import { heading } from '../../../test-support/org-headings.js'
import { seeded, storedFormula } from '../../../test-support/writer-workspace.js'
import { ChangeSets, type ChangeSetBody } from '../change-sets.js'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { partialIndexes, planOf, wholeScans } from '../db/whole-scans.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue, removePropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { rowHash, type KeptList, type RowHash } from './formula-columns.js'
import { readGraphColumns, readGraphUpTo } from './formula-graph-lists.js'
import { FormulaKeeper } from './formula-kept.js'
import type { GraphRows } from './formula-lists.js'
import { readRowBlock } from './formula-world.js'
import { fieldHolders } from './node-places.js'
import { createPlacement, movePlacement, removePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { getBlockReferences, getInverseRelations } from './references.js'
import { setBlockKind } from './search.js'
import { startSearchRuns } from './search-runs.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'

const id = (n: number) => `01b2f900-0000-7a00-a000-${n.toString(16).padStart(12, '0')}`
const STUDIO = id(1)
const KILN = id(2)
const GLAZE = id(3)
const LOG = id(4)
const SHELF = id(5)
const BATCH = id(6)
const SKETCH = id(7)
const WHEEL = id(8)
const ORDERS = id(10)
const SPRING = id(11)
const BOWLS = id(12)
const PLATES = id(13)
const SMALL = id(14)
const SUMMER = id(15)
const MUGS = id(16)
const FORMULA = id(20)
const TOOL = id(30)
const REMARK = id(31)
const FIRED_IN = id(32)

const kiln = formatOrgLink(KILN, 'Kiln')

/**
 * Studio holds the Kiln, a row whose text mentions it, three rows that will
 * hold it in a property, a sketch that links to it and becomes a code block,
 * and a Wheel nothing names; Orders holds Spring (Bowls, and Plates with
 * Small plates under it) and Summer (Mugs). One formula, so the keeper hears
 * every change set.
 */
const SOURCE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Library', LIBRARY_BLOCK_ID) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Studio', STUDIO) +
  heading(4, 'Kiln', KILN) +
  heading(4, `Glaze tests in the ${kiln}`, GLAZE) +
  heading(4, 'Firing log', LOG) +
  heading(4, 'Shelf notes', SHELF) +
  heading(4, 'Bisque batch', BATCH) +
  heading(4, `Sketch of the ${kiln}`, SKETCH) +
  heading(4, 'Wheel', WHEEL) +
  heading(3, 'Orders', ORDERS) +
  heading(4, 'Spring', SPRING) +
  heading(5, 'Bowls', BOWLS) +
  heading(5, 'Plates', PLATES) +
  heading(6, 'Small plates', SMALL) +
  heading(4, 'Summer', SUMMER) +
  heading(5, 'Mugs', MUGS) +
  heading(3, storedFormula('=1+1'), FORMULA, ':KIND: formula\n') +
  heading(2, 'Tags', TAGS_BLOCK_ID) +
  heading(2, 'Properties', PROPERTIES_BLOCK_ID) +
  heading(3, 'Tool', TOOL, ':TYPE: free\n') +
  heading(3, 'Remark', REMARK, ':TYPE: free\n') +
  heading(3, 'Fired in', FIRED_IN, ':TYPE: free\n:INVERSE: Firings\n')

const address = (holder: string, def: string) => ({ id: fieldRowId(holder, def), blockId: holder, propertyId: def })

const refs = (of: string, field?: string) => formulaSourceKey(field === undefined ? { kind: 'refs', of } : { kind: 'refs', of, field })
const links = (of: string) => formulaSourceKey({ kind: 'links', of })
const places = (of: string) => formulaSourceKey({ kind: 'places', of })
const descendants = (of: string) => formulaSourceKey({ kind: 'descendants', of })
const ancestors = (of: string) => formulaSourceKey({ kind: 'ancestors', of })

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-graph-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  const plain: Ctx = { db, requestOrgSync: () => {} }
  addPropertyValue(plain, address(LOG, TOOL), '', KILN)
  addPropertyValue(plain, address(SHELF, REMARK), `beside the ${kiln} at the back`, null)
  addPropertyValue(plain, address(BATCH, FIRED_IN), '', KILN)
  setBlockKind(plain, SKETCH, CODE_KIND)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The nodes a list's columns hold, in their order. */
const idsOf = (rowids: ArrayLike<number> | undefined) => Array.from(rowids ?? [], (rowid) => readRowBlock(db, true, rowid))

/** A source's list as the index reads it now. */
const read = (key: string) => idsOf(readGraphColumns(db, key, '.').columns?.rowids)

/**
 * The index with a keeper beside it, each change set given to it as the
 * session's drain gives them; `held` are the graph lists it keeps, as a
 * formula reading them would. `step` gives the change set and the statements
 * the keeper ran for it.
 */
async function session(held: readonly string[], options: { graphRows?: GraphRows; thread?: number; hash?: RowHash } = {}) {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const keeper = new FormulaKeeper({
    graphRows: options.graphRows ?? null,
    ...(options.thread === undefined ? {} : { limits: { thread: options.thread } }),
    hash: options.hash ?? rowHash,
  })
  const ctx: Ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    formulas: keeper,
  }
  keeper.open(ctx)
  await keeper.settled()
  keeper.holdLists(new Set(held))
  const lists = new Map(held.map((key) => [key, keeper.listFor(ctx, key)]))
  await keeper.settled()
  const list = (key: string): KeptList => {
    const kept = lists.get(key)
    if (kept === undefined) throw new Error(`no list held for ${key}`)
    return kept
  }
  const step = (): { body: ChangeSetBody; runs: number } => {
    const body = changes.drain()
    if (body === null) throw new Error('the write named nothing')
    const { runs } = counted(db, () => keeper.take(ctx, { ...body, results: [] }))
    return { body, runs }
  }
  /** `step` for a write that may have changed nothing. */
  const stepIfAny = (): void => {
    const body = changes.drain()
    if (body !== null) keeper.take(ctx, { ...body, results: [] })
  }
  /** What the keeper holds of a list: its nodes, in their order. */
  const kept = (key: string) => idsOf(list(key).rowids)
  return { ctx, keeper, step, stepIfAny, list, kept }
}

/** The ids of every list held, as the keeper holds them and as a read now gives them. */
function expectCurrent(s: { kept: (key: string) => Array<string | null> }, keys: readonly string[]): void {
  for (const key of keys) expect(s.kept(key), key).toEqual(read(key))
}

describe('the nodes that name a node', () => {
  it('are the ones References lists: under Mentioned in, under Appears as and under a property’s named section, in block order', () => {
    const plain: Ctx = { db, requestOrgSync: () => {} }
    const listed = getBlockReferences(plain, KILN, 100, 0, 100, 0, 100, 0, null)
    const mentioned = listed.mentionedIn.map((e) => e.block.id)
    const appears = listed.appearsAsProperty.flatMap((g) => g.entries.map((e) => e.block.id))
    const sections = getInverseRelations(plain, KILN).flatMap((s) => s.entries.map((e) => e.block.id))
    expect(mentioned).toEqual([GLAZE])
    expect(appears.sort()).toEqual([LOG, SHELF])
    expect(sections).toEqual([BATCH])
    // Block order is the order they were made in, which is the file's here.
    expect(read(refs(KILN))).toEqual([GLAZE, LOG, SHELF, BATCH])
    expect(new Set(read(refs(KILN)))).toEqual(new Set([...mentioned, ...appears, ...sections]))
  })

  it('in one property are its holders alone: of a value naming it, and of a value whose own text mentions it', () => {
    expect(read(refs(KILN, TOOL))).toEqual([LOG])
    expect(read(refs(KILN, REMARK))).toEqual([SHELF])
    expect(read(refs(KILN, FIRED_IN))).toEqual([BATCH])
    expect(read(refs(WHEEL, TOOL))).toEqual([])
  })

  it('leave out a code block that links to it, and take it once it is a plain row again', async () => {
    const s = await session([refs(KILN)])
    expect(s.kept(refs(KILN))).not.toContain(SKETCH)
    setBlockKind(s.ctx, SKETCH, null)
    expect(s.step().body.refs).toContain(KILN)
    expect(s.kept(refs(KILN))).toEqual([GLAZE, LOG, SHELF, BATCH, SKETCH].sort((a, b) => a.localeCompare(b)))
    expectCurrent(s, [refs(KILN)])
  })

  it('lose a referrer that goes to the Trash, and take it back when it returns', async () => {
    const keys = [refs(KILN), refs(KILN, TOOL)]
    const s = await session(keys)
    for (const referrer of [GLAZE, LOG, SHELF, BATCH]) {
      trashBlock(s.ctx, referrer)
      s.step()
      expect(s.kept(refs(KILN)), referrer).not.toContain(referrer)
      expectCurrent(s, keys)
      restoreBlock(s.ctx, referrer)
      s.step()
      expect(s.kept(refs(KILN)), referrer).toContain(referrer)
      expectCurrent(s, keys)
    }
  })

  it('follow a mention written and a value added or taken away, and are gone with the node', async () => {
    const keys = [refs(KILN), refs(KILN, TOOL)]
    const s = await session(keys)
    updateBlock(s.ctx, WHEEL, `Wheel beside the ${kiln}`, null)
    s.step()
    expect(s.kept(refs(KILN))).toContain(WHEEL)
    const value = addPropertyValue(s.ctx, address(MUGS, TOOL), '', KILN)
    s.step()
    expect(s.kept(refs(KILN, TOOL))).toEqual([LOG, MUGS])
    expectCurrent(s, keys)
    removePropertyValue(s.ctx, value.id)
    s.step()
    expect(s.kept(refs(KILN, TOOL))).toEqual([LOG])
    expectCurrent(s, keys)
    trashBlock(s.ctx, KILN)
    s.step()
    expect(s.list(refs(KILN)).state).toBe('gone')
    expect(s.list(refs(KILN, TOOL)).state).toBe('gone')
    restoreBlock(s.ctx, KILN)
    s.step()
    expect(s.list(refs(KILN)).state).toBe('ready')
    expectCurrent(s, keys)
  })
})

describe('a node’s links', () => {
  it('are the nodes its text links to and the nodes its properties name, each once', async () => {
    expect(read(links(GLAZE))).toEqual([KILN])
    expect(read(links(LOG))).toEqual([KILN])
    // A value's own text is its holder's: the node it mentions is one of the holder's links.
    expect(read(links(SHELF))).toEqual([KILN])
    // A code block's links are no links.
    expect(read(links(SKETCH))).toEqual([])
    const s = await session([links(GLAZE)])
    updateBlock(s.ctx, GLAZE, `Glaze tests in the ${kiln}, by the ${formatOrgLink(WHEEL, 'Wheel')}`, null)
    s.step()
    expect(s.kept(links(GLAZE))).toEqual([KILN, WHEEL])
    addPropertyValue(s.ctx, address(GLAZE, TOOL), '', MUGS)
    s.step()
    expect(s.kept(links(GLAZE))).toEqual([KILN, WHEEL, MUGS].sort((a, b) => a.localeCompare(b)))
    // A node it links to, trashed, leaves; and returns.
    trashBlock(s.ctx, WHEEL)
    s.step()
    expect(s.kept(links(GLAZE))).toEqual([KILN, MUGS])
    restoreBlock(s.ctx, WHEEL)
    s.step()
    expectCurrent(s, [links(GLAZE)])
    expect(s.kept(links(GLAZE))).toContain(WHEEL)
  })
})

describe('a node’s places', () => {
  /** The places `node-places.ts` and the rows give a node: its rows' parents, the Library, Favorites and Root left out, and its values' holders. */
  const placesOf = (node: string): Set<string> => {
    const parents = db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(node) as Array<string | null>
    const rows = parents.filter((p): p is string => p !== null && ![LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID, ROOT_BLOCK_ID].includes(p))
    return new Set([...rows, ...fieldHolders(db, node)])
  }

  it('are the parents of its rows and the holders of its values, oldest first', async () => {
    expect(read(places(KILN))).toEqual([STUDIO, LOG, BATCH])
    expect(new Set(read(places(KILN)))).toEqual(placesOf(KILN))
    const s = await session([places(KILN)])
    createPlacement(s.ctx, KILN, ORDERS, positionAfterLast(db, ORDERS))
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, LOG, BATCH, ORDERS])
    const value = addPropertyValue(s.ctx, address(MUGS, TOOL), '', KILN)
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, LOG, BATCH, ORDERS, MUGS])
    expect(new Set(s.kept(places(KILN)))).toEqual(placesOf(KILN))
    removePropertyValue(s.ctx, value.id)
    s.step()
    // A place in the Trash is no place; back, it is one again.
    trashBlock(s.ctx, LOG)
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, BATCH, ORDERS])
    restoreBlock(s.ctx, LOG)
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, LOG, BATCH, ORDERS])
    // The parent of its second row trashed: the Kiln stays, with one place fewer.
    trashBlock(s.ctx, ORDERS)
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, LOG, BATCH])
    restoreBlock(s.ctx, ORDERS)
    s.step()
    expect(s.kept(places(KILN))).toEqual([STUDIO, LOG, BATCH, ORDERS])
    expectCurrent(s, [places(KILN)])
  })
})

describe('the nodes under a node', () => {
  it('come in the outline’s order, a clone at its first meeting, a trashed subtree left out', async () => {
    const key = descendants(ORDERS)
    expect(read(key)).toEqual([SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS])
    const s = await session([key])
    // A clone of Bowls under Summer, and of Summer under Plates: each node once, where an outline's reader meets it first.
    createPlacement(s.ctx, BOWLS, SUMMER, positionAfterLast(db, SUMMER))
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS])
    createPlacement(s.ctx, SUMMER, PLATES, positionAfterLast(db, PLATES))
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS])
    expectCurrent(s, [key])
    const made = createBlock(s.ctx, 'Saucers', null, PLATES, positionAfterLast(db, PLATES)).block.id
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS, made])
    trashBlock(s.ctx, PLATES)
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, SUMMER, MUGS])
    expectCurrent(s, [key])
    restoreBlock(s.ctx, PLATES)
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS, made])
    expectCurrent(s, [key])
  })

  it('follow a row moved, and a ring of rows ends', async () => {
    const key = descendants(ORDERS)
    const s = await session([key])
    const row = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(SMALL, PLATES) as string
    movePlacement(s.ctx, row, SUMMER, positionAfterLast(db, SUMMER))
    s.step()
    expect(s.kept(key)).toEqual([SPRING, BOWLS, PLATES, SUMMER, MUGS, SMALL])
    // Orders placed under its own Mugs: it is never one of the nodes under itself.
    db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(id(99), ORDERS, MUGS, 'a0', 1)
    expect(read(key)).toEqual([SPRING, BOWLS, PLATES, SUMMER, MUGS, SMALL])
  })
})

describe('the nodes above a node', () => {
  it('are each step’s first place, nearest first, and follow a move', async () => {
    const key = ancestors(SMALL)
    expect(read(key)).toEqual([PLATES, SPRING, ORDERS, HOME_BLOCK_ID])
    const s = await session([key])
    const row = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(PLATES, SPRING) as string
    movePlacement(s.ctx, row, SUMMER, positionAfterLast(db, SUMMER))
    s.step()
    expect(s.kept(key)).toEqual([PLATES, SUMMER, ORDERS, HOME_BLOCK_ID])
    // With a second row in the Studio, the first place trashed leaves the second, and comes back first.
    createPlacement(s.ctx, SMALL, STUDIO, positionAfterLast(db, STUDIO))
    s.step()
    expect(s.kept(key)).toEqual([PLATES, SUMMER, ORDERS, HOME_BLOCK_ID])
    trashBlock(s.ctx, ORDERS)
    s.step()
    expect(s.kept(key)).toEqual([STUDIO, HOME_BLOCK_ID])
    restoreBlock(s.ctx, ORDERS)
    s.step()
    expect(s.kept(key)).toEqual([PLATES, SUMMER, ORDERS, HOME_BLOCK_ID])
    expectCurrent(s, [key])
  })
})

describe('a kept graph list', () => {
  const KEYS = [refs(KILN), refs(KILN, TOOL), links(GLAZE), places(KILN), descendants(ORDERS), ancestors(SMALL)]

  it('is read again by the change set that touches it, and by no other', async () => {
    const s = await session(KEYS)
    const versions = () => Object.fromEntries(KEYS.map((key) => [key, s.list(key).version]))
    /** The lists a write's change set read again. */
    const readAgain = (write: () => void): string[] => {
      const before = versions()
      write()
      s.step()
      const after = versions()
      return KEYS.filter((key) => after[key] !== before[key])
    }
    // `refs` names the Kiln: a mention written elsewhere.
    expect(readAgain(() => updateBlock(s.ctx, MUGS, `Mugs for the ${kiln}`, null))).toEqual([refs(KILN), refs(KILN, TOOL)])
    // `fields` names Glaze tests: a value of its own.
    expect(readAgain(() => addPropertyValue(s.ctx, address(GLAZE, REMARK), 'thin', null))).toEqual([links(GLAZE)])
    // `places` names the Kiln: a second row of it.
    expect(readAgain(() => createPlacement(s.ctx, KILN, SUMMER, positionAfterLast(db, SUMMER)))).toContain(places(KILN))
    // `lists` names a node under Orders: a row made there.
    expect(readAgain(() => createBlock(s.ctx, 'Cups', null, SPRING, positionAfterLast(db, SPRING)))).toEqual([descendants(ORDERS)])
    // `places` names a node above Small plates: Spring moved.
    const row = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(SPRING, ORDERS) as string
    expect(readAgain(() => movePlacement(s.ctx, row, STUDIO, positionAfterLast(db, STUDIO)))).toEqual(
      expect.arrayContaining([descendants(ORDERS), ancestors(SMALL)]),
    )
    for (const key of KEYS) expect(s.kept(key), key).toEqual(read(key))
  })

  it('costs a change set that names none of it no statement', async () => {
    const s = await session(KEYS)
    const before = KEYS.map((key) => s.list(key).version)
    updateBlock(s.ctx, WHEEL, 'Wheel, oiled', null)
    const { body, runs } = s.step()
    expect(body.blocks).toContain(WHEEL)
    expect(runs).toBe(0)
    expect(KEYS.map((key) => s.list(key).version)).toEqual(before)
  })

  it('sets a row’s own cell in place, with no read of the list', async () => {
    const key = descendants(ORDERS)
    const s = await session([key])
    const at = s.kept(key).indexOf(MUGS)
    const version = s.list(key).version
    updateBlock(s.ctx, MUGS, '12', null)
    s.step()
    expect(s.list(key).nums[at]).toBe(12)
    expect(s.list(key).version).toBe(version)
  })

  /** Every id in one of three hashes: each row a change set names is found among others. */
  const weakHash: RowHash = (node) => node.charCodeAt(node.length - 1) % 3

  it.each([
    { seed: 0x6a01, hash: rowHash, hashes: 'the keeper’s hash' },
    { seed: 0x6a02, hash: weakHash, hashes: 'ids sharing three hashes' },
  ])('equals a read from scratch after every write of a walk, with $hashes', { timeout: 60_000 }, async ({ seed, hash }) => {
    const NODES = [STUDIO, KILN, GLAZE, LOG, SHELF, BATCH, SKETCH, WHEEL, ORDERS, SPRING, BOWLS, PLATES, SMALL, SUMMER, MUGS]
    const keys = NODES.flatMap((x) => [refs(x), refs(x, TOOL), links(x), places(x), descendants(x), ancestors(x)])
    const s = await session(keys, { hash })
    const random = seeded(seed)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T
    const trashed = (x: string) => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(x) !== undefined
    const rowsOf = (x: string) =>
      db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id NOT IN (?, ?)').pluck().all(x, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as string[]
    /** Whether `x` may go under `parent` with no ring of rows. */
    const fits = (x: string, parent: string) => x !== parent && !trashed(x) && !trashed(parent) && !read(descendants(x)).includes(parent)
    const values: string[] = []
    const ops: Array<(n: number) => void> = [
      (n) => updateBlock(s.ctx, pick(NODES), `Note ${n} on the ${formatOrgLink(pick(NODES), 'thing')}`, null),
      (n) => updateBlock(s.ctx, pick(NODES), `Note ${n}`, null),
      () => {
        const [x, parent] = [pick(NODES), pick(NODES)]
        if (fits(x, parent)) createPlacement(s.ctx, x, parent, positionAfterLast(db, parent))
      },
      () => {
        const [x, parent] = [pick(NODES), pick(NODES)]
        const row = rowsOf(x)[0]
        if (row !== undefined && fits(x, parent)) movePlacement(s.ctx, row, parent, positionAfterLast(db, parent))
      },
      () => {
        // A row taken away: a node's last one too, which leaves it with no row of its own.
        const rows = rowsOf(pick(NODES))
        if (rows.length > 0) removePlacement(s.ctx, pick(rows))
      },
      (n) => {
        // A value's own text written, with a mention or with none.
        const own = db
          .prepare('SELECT v.ref_block_id FROM block_property_values v WHERE NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = v.ref_block_id)')
          .pluck()
          .all() as string[]
        if (own.length > 0) updateBlock(s.ctx, pick(own), pick([`Remark ${n}`, `Remark ${n} on the ${formatOrgLink(pick(NODES), 'thing')}`]), null)
      },
      () => {
        const x = pick(NODES)
        if (!trashed(x)) trashBlock(s.ctx, x)
      },
      () => {
        const roots = NODES.filter((node) => db.prepare('SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL').get(node) !== undefined)
        if (roots.length > 0) restoreBlock(s.ctx, pick(roots))
      },
      () => values.push(addPropertyValue(s.ctx, address(pick(NODES), pick([TOOL, REMARK, FIRED_IN])), '', pick(NODES)).id),
      (n) => values.push(addPropertyValue(s.ctx, address(pick(NODES), REMARK), `Remark ${n} on the ${formatOrgLink(pick(NODES), 'thing')}`, null).id),
      () => {
        const value = values.splice(Math.floor(random() * values.length), 1)[0]
        if (value !== undefined) removePropertyValue(s.ctx, value)
      },
      () => {
        setBlockKind(s.ctx, pick(NODES), pick([CODE_KIND, null]))
      },
      // A property set by a formula is read no more: its values name nothing until it is yours again.
      () => updatePropertyDefinition(s.ctx, pick([TOOL, REMARK, FIRED_IN]), { setBy: pick(['formula', null] as const) }),
    ]
    for (let n = 0; n < 500; n++) {
      const op = pick(ops)
      try {
        op(n)
      } catch {
        // why: a write the services refuse (a row under a tag's Fields, a restore of a node gone) is no step of the walk.
      }
      s.stepIfAny()
      for (const key of keys) expect(s.kept(key), `step ${n}, ${key}`).toEqual(read(key))
    }
  })

  it('is read with no large table read whole, by the rule the budgets hold every gesture to', () => {
    const partial = partialIndexes(db)
    const sources = new Set(KEYS.flatMap((key) => counted(db, () => readGraphUpTo(db, key, '.', rowHash, 5000)).sources))
    // The node's kind and one read a list at least; the counts that say how long a list may be.
    expect(sources.size).toBeGreaterThan(KEYS.length)
    for (const sql of sources) {
      // The plan is the same whatever the parameters hold.
      const named = Object.fromEntries([...sql.matchAll(/@(\w+)/gu)].map((m) => [m[1] ?? '', '']))
      const plan = planOf(db, sql, Object.keys(named).length > 0 ? [named] : [...sql.matchAll(/\?/gu)].map(() => '[]'))
      expect(plan.length, sql).toBeGreaterThan(0)
      expect(wholeScans(sql, plan, partial), sql).toEqual([])
    }
  })

  it('is gone for a node that is none, and never read for a block’s id', async () => {
    const s = await session([refs(id(404)), descendants(id(404))])
    expect(s.list(refs(id(404))).state).toBe('gone')
    expect(s.list(descendants(id(404))).state).toBe('gone')
    expect(readGraphColumns(db, KILN, '.').columns).toBeNull()
  })
})

describe('the search thread', () => {
  const KEYS = [refs(KILN), refs(KILN, TOOL), links(GLAZE), places(KILN), descendants(ORDERS), ancestors(SMALL), refs(id(404))]

  it('reads each list as the main process does, and a list past the keeper’s length lands from it', { timeout: 60_000 }, async () => {
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../search-worker.ts')
    const runs = startSearchRuns({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(dir, DB_FILENAME),
    })
    try {
      for (const key of KEYS) expect(await runs.formulaGraph(key, '.'), key).toEqual(readGraphColumns(db, key, '.'))
      // Past two nodes a list is read on the thread: out at first, then as a read here gives it.
      let asked = 0
      const long = [refs(KILN), places(KILN), descendants(ORDERS)]
      const short = [links(GLAZE), ancestors(SMALL)]
      const s = await session([], {
        thread: 2,
        graphRows: (key, mark) => {
          asked++
          return runs.formulaGraph(key, mark)
        },
      })
      s.keeper.holdLists(new Set([...long, ...short]))
      const lists = [...long, ...short].map((key) => s.keeper.listFor(s.ctx, key))
      expect(lists.map((list) => list.state)).toEqual(['reading', 'reading', 'reading', 'ready', 'ready'])
      await s.keeper.settled()
      expect(asked).toBe(long.length)
      for (const list of lists) expect(idsOf(list.rowids), list.node).toEqual(read(list.node))
      // Read again whole there when a change set touches it.
      updateBlock(s.ctx, WHEEL, `Wheel beside the ${kiln}`, null)
      s.step()
      await s.keeper.settled()
      expect(asked).toBe(long.length + 1)
      expect(idsOf(lists[0]?.rowids)).toEqual(read(refs(KILN)))
      expect(idsOf(lists[0]?.rowids)).toContain(WHEEL)
    } finally {
      runs.stop()
    }
  })
})
