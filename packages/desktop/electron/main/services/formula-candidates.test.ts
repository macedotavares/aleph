// The formula picker's nodes, pointing's fits and the picker's prefilter
// (FX3, docs/plans/fx3-picking-and-pointing.md 2.3, `formula-candidates.ts`),
// on an invented budget under Home: Groceries with the rows 12.40, 8.15 and
// 23.00, a prose row "Groceries for the weekend", Rent `=800`, Total
// `=SUM(ABOVE)` and Double `=[[Total]]*2`; and the tags offered where a list
// is taken (FX4, docs/plans/fx4-formulas-in-fields.md 2.15).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, fitAs, type FormulaCandidate, type FormulaSlotShape } from '@aleph/shared'
import { DAY, DAY_ROW, HOME, PERSON, PROJECT, SEARCH, SOURCE, STEP, storedFormula } from '../../../test-support/writer-workspace.js'
import { counted } from '../../../test-support/counted.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { formulaCandidates, formulaFits } from './formula-candidates.js'
import { formulaFitSql } from './formula-fit-sql.js'
import { FormulaKeeper } from './formula-kept.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { getSearchQuery } from './search-queries.js'
import { settleCounts } from './kept-counts.js'
import { addTag } from './tag-edits.js'
import { liveTagIdOf } from './tag-lineage.js'
import { trashBlock } from './trash.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-candidates-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const NUMBER: FormulaSlotShape = { shape: 'value', takes: 'number' }
const ANY: FormulaSlotShape = { shape: 'value', takes: 'any' }
/** Where a function takes a node: REFS, LINKS, PLACES, DESCENDANTS and DAYOF (FX6, D10). */
const NODE: FormulaSlotShape = { shape: 'node', takes: 'any' }
const PLACES: readonly FormulaSlotShape[] = [
  NUMBER,
  { shape: 'value', takes: 'test' },
  ANY,
  { shape: 'list', takes: 'any' },
  { shape: 'either', takes: 'number' },
  { shape: 'either', takes: 'test' },
  { shape: 'either', takes: 'any' },
  // ANCESTOR's count (#1576).
  { shape: 'value', takes: 'level' },
  NODE,
]

const ctx0 = (): Ctx => ({ db, requestOrgSync: () => {} })

/** `id` made a formula of `typed`, as the gesture and the typing do. */
function asFormula(ctx: Ctx, id: string, typed: string): void {
  setBlockKind(ctx, id, FORMULA_KIND)
  updateBlock(ctx, id, storedFormula(typed), null)
}

/** A row under `parent` at `position`; a formula when its text starts with `=` or holds ` =`. */
function row(ctx: Ctx, parent: string, text: string, position: string): string {
  const formula = text.startsWith('=') || text.includes(' =')
  const id = createBlock(ctx, formula ? '' : text, null, parent, position).block.id
  if (formula) asFormula(ctx, id, text)
  return id
}

/** The budget under Home, after its rows. */
function budget(ctx: Ctx) {
  const groceries = row(ctx, HOME, 'Groceries', 'z1')
  const numbers = ['12.40', '8.15', '23.00'].map((n, i) => row(ctx, groceries, n, `a${String(i)}`))
  const prose = row(ctx, HOME, 'Groceries for the weekend', 'z2')
  const rent = row(ctx, HOME, 'Rent =800', 'z3')
  const total = row(ctx, HOME, 'Total =SUM(ABOVE)', 'z4')
  const double = row(ctx, HOME, '', 'z5')
  asFormula(ctx, double, `Double =[[id:${total}][Total]]*2`)
  return { groceries, numbers, prose, rent, total, double }
}

/** A keeper opened on the index as it stands, its values worked out. */
async function opened(): Promise<Ctx> {
  const keeper = new FormulaKeeper({
    searchRows: async (c, id) => {
      const query = getSearchQuery(c, id)
      return query === null ? null : (await executeSearchQuery(ctx0(), id, query)).map((r) => r.block.id)
    },
  })
  const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
  keeper.open(ctx)
  await keeper.settled()
  return ctx
}

const ids = (list: readonly FormulaCandidate[]) => list.map((c) => c.id)

describe('the formula picker’s nodes', () => {
  it('say which shared node holds each, and nothing of one no shared node holds', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    db.prepare('INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?)').run(b.rent, b.rent)
    const nodes = formulaCandidates(await opened(), self, 'r', NUMBER)
    expect(nodes.find((c) => c.id === b.rent)?.sharedNode).toBe(b.rent)
    expect(nodes.filter((c) => c.id !== b.rent && c.sharedNode !== undefined)).toEqual([])
  })

  it('in a number place offer the list as its sum and its numbers by its word, and leave the prose row out', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, 'Gro', NUMBER)
    expect(ids(got)).toEqual(expect.arrayContaining([b.groceries, ...b.numbers]))
    expect(ids(got)).not.toContain(b.prose)
    const sum = got.find((c) => c.id === b.groceries)
    expect(sum).toMatchObject({ label: 'Groceries', as: 'sum', rows: 3 })
    expect(sum?.value).toBeUndefined()
    // The numbers come with their values and their path, in the same answer.
    expect(got.find((c) => c.id === b.numbers[0])).toMatchObject({
      label: '12.40',
      as: 'link',
      value: { value: { kind: 'number', value: 12.4 } },
      ancestors: [{ blockId: HOME }, { blockId: b.groceries }],
    })
  })

  it('in a place that takes any value offer the prose row too, and each node as a link', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, 'Gro', ANY)
    expect(ids(got)).toEqual(expect.arrayContaining([b.groceries, b.prose, ...b.numbers]))
    expect(got.every((c) => c.as === 'link')).toBe(true)
    expect(got.find((c) => c.id === b.prose)?.value).toEqual({ value: { kind: 'text', value: 'Groceries for the weekend' } })
  })

  it('never offer the formula being edited, nor a formula that reads it', async () => {
    const b = budget(ctx0())
    const below = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), below, '=1+')
    const ctx = await opened()
    expect(ids(formulaCandidates(ctx, b.total, 'Dou', NUMBER))).toEqual([])
    expect(ids(formulaCandidates(ctx, b.total, 'Total', ANY))).toEqual([])
    expect(ids(formulaCandidates(ctx, b.total, 'Rent', NUMBER))).toEqual([b.rent])
    // Total sums the rows above it, Rent among them, and Double reads Total.
    expect(ids(formulaCandidates(ctx, b.rent, 'Dou', NUMBER))).toEqual([])
    expect(ids(formulaCandidates(ctx, b.rent, 'Total', NUMBER))).toEqual([])
    // A formula below Total is read by none of them: Total and Double are offered there.
    expect(formulaCandidates(ctx, below, 'Dou', NUMBER)).toMatchObject([{ id: b.double, value: { value: { kind: 'number', value: 1600 } } }])
    // Double's text links Total, so the word finds it too; the node named it comes first.
    expect(ids(formulaCandidates(ctx, below, 'Total', NUMBER))).toEqual([b.total, b.double])
  })

  it('rank the nearest node first among those named alike, whatever the search’s order', async () => {
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=')
    const near = row(ctx0(), HOME, 'Fuel', 'z0')
    // Made later, so the search lists it first.
    const far = row(ctx0(), STEP, 'Fuel', 'zz')
    const ctx = await opened()
    expect(ids(formulaCandidates(ctx, self, 'Fuel', ANY))).toEqual([near, far])
  })

  it('with nothing typed list the rows beside the formula that fit, nearest first', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, '', NUMBER)
    // Double, Total and Rent, then Groceries as its sum; the prose row between them doesn't fit.
    expect(ids(got).slice(0, 4)).toEqual([b.double, b.total, b.rent, b.groceries])
    expect(ids(got)).not.toContain(b.prose)
    expect(got[3]).toMatchObject({ as: 'sum', rows: 3 })
    expect(got[2]?.value).toEqual({ value: { kind: 'number', value: 800 } })
    // The rows beside Home come after, a list among them taken as its sum.
    expect(ids(got)).not.toContain(HOME)
  })

  it('with nothing typed in a day list that day’s rows and stop, never the days beside it (backlog #1510)', async () => {
    const before = getOrCreateDate(ctx0(), 2026, 9, 29).dayId
    const after = getOrCreateDate(ctx0(), 2026, 9, 28).dayId
    const groceries = row(ctx0(), DAY, 'Groceries', 'z1')
    for (const [i, n] of ['12.40', '8.15'].entries()) row(ctx0(), groceries, n, `a${String(i)}`)
    const self = row(ctx0(), DAY, '', 'z2')
    asFormula(ctx0(), self, '=')
    const ctx = await opened()
    const got = ids(formulaCandidates(ctx, self, '', ANY))
    expect(got).toEqual([groceries, DAY_ROW])
    expect(got).not.toContain(before)
    expect(got).not.toContain(after)
  })

  it('find a named formula on another page by part of its name, the nearer one first (backlog #1513)', async () => {
    // Rent on a project's step, the formula on Home: two pages apart.
    const rent = row(ctx0(), STEP, 'Rent =800', 'zz')
    const near = row(ctx0(), HOME, 'Renovation =120', 'z1')
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, 'Ren', NUMBER)
    expect(ids(got)).toEqual([near, rent])
    expect(got[1]).toMatchObject({ label: 'Rent', as: 'link', value: { value: { kind: 'number', value: 800 } } })
  })

  it('with nothing typed list the rows beside the formula, then every named formula in the workspace, last changed first (backlog #1513)', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    // Named formulas on other pages, in a day among them; a formula with no name and a trashed one are no variables.
    const fuel = row(ctx0(), DAY, 'Fuel =40', 'z1')
    const savings = row(ctx0(), STEP, 'Savings =1000', 'zz')
    const unnamed = row(ctx0(), STEP, '=1+2', 'zy')
    const gone = row(ctx0(), STEP, 'Gone =5', 'zx')
    trashBlock(ctx0(), gone)
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(9_000_000_000_000, savings)
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(8_000_000_000_000, fuel)
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, '', NUMBER)
    // The rows beside the formula first, as before.
    expect(ids(got).slice(0, 4)).toEqual([b.double, b.total, b.rent, b.groceries])
    // Then the named formulas, last changed first; Rent, Total and Double, beside it, listed once.
    expect(ids(got).slice(-2)).toEqual([savings, fuel])
    expect(ids(got)).not.toContain(unnamed)
    expect(ids(got)).not.toContain(gone)
    expect(ids(got)).not.toContain(self)
    expect(new Set(ids(got)).size).toBe(got.length)
    expect(got.find((c) => c.id === savings)).toMatchObject({
      label: 'Savings',
      as: 'link',
      value: { value: { kind: 'number', value: 1000 } },
      ancestors: [{ blockId: HOME }, { blockId: PROJECT }, { blockId: STEP }],
    })
  })

  it('with nothing typed list at most 20 named formulas past the rows beside it, read in as many statements for 25 as for 3 (backlog #1513)', async () => {
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const variables = new Set<string>()
    const named = (from: number, to: number) => {
      for (let i = from; i < to; i++) variables.add(row(ctx0(), STEP, `Var${String(i)} =${String(i)}`, `y${String(i).padStart(3, '0')}`))
    }
    const listed = (got: readonly FormulaCandidate[]) => ids(got).filter((id) => variables.has(id))
    named(0, 3)
    const first = await opened()
    const few = counted(db, () => formulaCandidates(first, self, '', NUMBER))
    expect(listed(few.result)).toHaveLength(3)
    named(3, 25)
    const ctx = await opened()
    const many = counted(db, () => formulaCandidates(ctx, self, '', NUMBER))
    expect(listed(many.result)).toHaveLength(20)
    expect(many.runs).toBe(few.runs)
  })

  it('count a list the formula is a row of without it, as its sum adds the rows (backlog #1507)', async () => {
    const b = budget(ctx0())
    // The formula typed as Groceries' fourth row, summing the three above it.
    const self = row(ctx0(), b.groceries, '', 'a3')
    asFormula(ctx0(), self, '=1+')
    const ctx = await opened()
    const sum = formulaCandidates(ctx, self, 'Gro', NUMBER).find((c) => c.id === b.groceries)
    expect(sum).toMatchObject({ as: 'sum', rows: 3 })
    expect(await ctx.formulas?.preview(ctx, self, `SUM([[id:${b.groceries}][Groceries]])`)).toEqual({ value: { kind: 'number', value: 43.55 } })
    // A list whose one row is the formula has nothing to add up: no list to offer.
    const alone = row(ctx0(), HOME, 'Spare', 'z7')
    const lone = row(ctx0(), alone, '', 'a0')
    asFormula(ctx0(), lone, '=1+')
    const again = await opened()
    expect(ids(formulaCandidates(again, lone, 'Spare', NUMBER))).not.toContain(alone)
    expect(formulaFits(again, lone, NUMBER, [alone, b.groceries])).toEqual({ [b.groceries]: { as: 'sum' } })
  })

  it('agree with pointing’s fits for every node of the page, in every place', async () => {
    const b = budget(ctx0())
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=')
    const ctx = await opened()
    const page = [b.groceries, ...b.numbers, b.prose, b.rent, b.total, b.double, self]
    for (const slot of PLACES) {
      const fits = formulaFits(ctx, self, slot, page)
      expect(fits[self]).toBeUndefined()
      const listed = ['Gro', 'Rent', 'Total', 'Double'].flatMap((q) => formulaCandidates(ctx, self, q, slot)).filter((c) => page.includes(c.id))
      // Each node the picker lists is taken by pointing the same way, and what the picker lists of the page is what pointing takes.
      expect(
        listed.filter((c) => fits[c.id]?.as !== c.as).map((c) => c.label),
        JSON.stringify(slot),
      ).toEqual([])
      expect(Object.keys(fits).sort(), JSON.stringify(slot)).toEqual([...new Set(ids(listed))].sort())
    }
    // Editing Total, Double reads it: never a fit there.
    expect(formulaFits(ctx, b.total, NUMBER, page)).not.toHaveProperty(b.double)
  })

  it('read as many statements for a list of 10 rows as for one of 10,000', async () => {
    const small = row(ctx0(), HOME, 'Pantry', 'z1')
    const large = row(ctx0(), HOME, 'Cellar', 'z2')
    grow(small, 'c1', 10)
    grow(large, 'c2', 10_000)
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const ctx = await opened()
    const pantry = counted(db, () => formulaCandidates(ctx, self, 'Pantry', NUMBER))
    const cellar = counted(db, () => formulaCandidates(ctx, self, 'Cellar', NUMBER))
    expect(ids(pantry.result)).toHaveLength(6)
    expect(ids(cellar.result)).toHaveLength(6)
    expect(cellar.result[0]).toMatchObject({ as: 'sum', rows: 10_000 })
    expect(cellar.runs).toBe(pantry.runs)
  })

  // A word half the rows hold, in a place where none of them fits: the rows
  // that may fit are read, and the word's half is never walked or listed
  // (2.14's miss at a million blocks, FX3 step 5).
  it('read as many statements for a word half of 2,000 rows hold as of 20,000, where none of them fits', async () => {
    const long = row(ctx0(), HOME, 'Long', 'z1')
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=1+')
    const runs: number[] = []
    // 2,000 rows, then 18,000 more.
    for (const [k, n] of [2_000, 18_000].entries()) {
      grow(long, `c${String(k)}`, n, ORDER_ROW)
      const ctx = await opened()
      // The counts settled, as each change set settles them before the window asks.
      settleCounts(db)
      const order = counted(db, () => formulaCandidates(ctx, self, 'order', NUMBER))
      const either = counted(db, () => formulaCandidates(ctx, self, 'order', { shape: 'either', takes: 'number' }))
      expect(ids(order.result)).toEqual([])
      expect(ids(either.result)).toEqual([])
      expect(order.sources.filter((src) => src.includes(WALK_PAGE))).toEqual([])
      expect(either.sources.filter((src) => src.includes(WALK_PAGE))).toEqual([])
      // A place that takes a list reads the tags too, and settles their counts first (FX4 2.15): two statements.
      expect(either.runs).toBe(order.runs + 2)
      runs.push(order.runs)
    }
    expect(runs[1]).toBe(runs[0])
    expect(runs[0]).toBeLessThanOrEqual(20)
  })

  it('offer a tag named by the word where a list is taken, with its count, and none where a value is or nothing is typed (FX4 2.15)', async () => {
    const b = budget(ctx0())
    addTag(ctx0(), b.numbers[0] ?? '', 'groceries_run')
    addTag(ctx0(), b.numbers[1] ?? '', 'groceries_run')
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=SUM(')
    const ctx = await opened()
    const tagsOf = (list: readonly FormulaCandidate[]) => list.filter((c) => c.tag === true)
    for (const slot of [
      { shape: 'list', takes: 'number' },
      { shape: 'either', takes: 'number' },
    ] as const) {
      const got = formulaCandidates(ctx, self, 'groceries run', slot)
      expect(tagsOf(got), slot.shape).toEqual([expect.objectContaining({ label: 'groceries_run', as: 'link', rows: 2, tag: true })])
      // Its own block named exactly, the tag stands in the block's place, first, once (backlog #1567).
      expect(got.findIndex((c) => c.tag === true)).toBe(0)
      expect(got.filter((c) => c.label === 'groceries_run')).toHaveLength(1)
    }
    expect(tagsOf(formulaCandidates(ctx, self, 'groceries', NUMBER))).toEqual([])
    expect(tagsOf(formulaCandidates(ctx, self, '', { shape: 'list', takes: 'number' }))).toEqual([])
    // A `#` where a tag fits: the tags alone, every one with nothing typed, as in ANCESTOR's place (#1576).
    const level = { shape: 'value', takes: 'level' } as const
    const every = formulaCandidates(ctx, self, '', level, true)
    expect(every.every((c) => c.tag === true)).toBe(true)
    expect(every[0]).toEqual(expect.objectContaining({ label: 'groceries_run', rows: 2 }))
    expect(every.map((c) => c.rows)).toEqual(every.map((c) => c.rows).sort((x, y) => (y ?? 0) - (x ?? 0)))
    expect(formulaCandidates(ctx, self, 'groc', level, true).every((c) => c.tag === true)).toBe(true)
  })

  it('where a node is taken offer every node the word names by its link, a list and a prose row among them, and a tag by its name; pointing takes each the same way (FX6, D10)', async () => {
    const b = budget(ctx0())
    addTag(ctx0(), b.numbers[0] ?? '', 'groceries_run')
    const self = row(ctx0(), HOME, '', 'z6')
    asFormula(ctx0(), self, '=COUNTA(REFS(')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, 'Gro', NODE)
    expect(ids(got)).toEqual(expect.arrayContaining([b.groceries, b.prose, ...b.numbers]))
    expect(got.every((c) => c.as === 'link')).toBe(true)
    // A node with rows is the node itself here: its link, with no sum.
    expect(got.find((c) => c.id === b.groceries)).toMatchObject({ label: 'Groceries', as: 'link' })
    // A tag named by the word, as its link; `#` lists the tags alone.
    const tag = liveTagIdOf(db, 'groceries_run') ?? ''
    expect(formulaCandidates(ctx, self, 'groceries run', NODE).find((c) => c.tag === true)).toMatchObject({ id: tag, as: 'link' })
    expect(ids(formulaCandidates(ctx, self, '', NODE, true))).toContain(tag)
    // `@` with nothing typed: the rows beside the formula, whatever they hold.
    expect(ids(formulaCandidates(ctx, self, '', NODE))).toEqual(expect.arrayContaining([b.prose, b.rent, b.total, b.groceries]))
    // Pointing: every node of the page by its link, the formula itself left out.
    expect(formulaFits(ctx, self, NODE, [b.groceries, b.prose, b.rent, b.numbers[0] ?? '', self])).toEqual({
      [b.groceries]: { as: 'link' },
      [b.prose]: { as: 'link' },
      [b.rent]: { as: 'link' },
      [b.numbers[0] ?? '']: { as: 'link' },
    })
    // Where a property's name is taken no node fits, found or pointed at, and no statement runs.
    const name = { shape: 'field', takes: 'any' } as const
    const found = counted(db, () => formulaCandidates(ctx, self, 'Gro', name))
    const pointed = counted(db, () => formulaFits(ctx, self, name, [b.groceries, b.prose]))
    expect([found.result, found.runs, pointed.result, pointed.runs]).toEqual([[], 0, {}, 0])
  })

  it('list a tag once, as its tag row with its nodes counted, in its block’s place where the block fits as a node too (backlog #1567)', async () => {
    const b = budget(ctx0())
    addTag(ctx0(), b.numbers[0] ?? '', 'pantry')
    addTag(ctx0(), b.numbers[1] ?? '', 'pantry')
    const tag = liveTagIdOf(db, 'pantry') ?? ''
    // A row under the tag's own block, as its Fields: the block alone would list as a node with one row.
    row(ctx0(), tag, 'a row under the tag', 'a')
    const self = row(ctx0(), HOME, '', 'z7')
    asFormula(ctx0(), self, '=SUM(')
    const ctx = await opened()
    const got = formulaCandidates(ctx, self, 'pantry', { shape: 'list', takes: 'number' })
    expect(got.filter((c) => c.id === tag)).toEqual([expect.objectContaining({ label: 'pantry', rows: 2, tag: true })])
    // Named exactly, the block ranked first: the tag's row stands there, the one Enter picks.
    expect(got[0]).toEqual(expect.objectContaining({ id: tag, tag: true }))
  })
})

/** A page of the picker search's walk of the newest rows. */
const WALK_PAGE = 'ORDER BY b.updated_at DESC, b.rowid DESC LIMIT 200'

/** The number a grown row holds. */
const NUMBER_ROW = 'CAST(i % 97 AS TEXT)'
/** Every other row the word "Order" and a number, the rest a number. */
const ORDER_ROW = "CASE WHEN i % 2 = 0 THEN 'Order ' || (i % 97) ELSE CAST(i % 97 AS TEXT) END"

/** `n` rows under `parent`, each holding `content`, written straight into the index. */
function grow(parent: string, prefix: string, n: number, content: typeof NUMBER_ROW | typeof ORDER_ROW = NUMBER_ROW): void {
  const rows = `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(n - 1)})`
  db.exec(`${rows} INSERT INTO blocks (id, content, created_at, updated_at) SELECT printf('${prefix}000000-0000-4000-a000-%012d', i), ${content}, 0, 0 FROM n`)
  db.exec(
    `${rows} INSERT INTO placements (id, block_id, parent_id, position, created_at) ` +
      `SELECT printf('${prefix}100000-0000-4000-a000-%012d', i), printf('${prefix}000000-0000-4000-a000-%012d', i), '${parent}', printf('a%08d', i), 0 FROM n`,
  )
}

// Every kind of node, each read by the prefilter and by `fitAs` from its cell:
// the prefilter keeps every node that fits, in every place, and the few more it
// keeps are those its text can't tell apart, which `fitAs` leaves out.
describe('the prefilter and the fit rule', () => {
  it('keep every node that fits, in every place, and keep more only where the text can’t tell', async () => {
    const c = ctx0()
    const kinds = row(c, HOME, 'Kinds', 'z9')
    const at = (n: number) => `k${String(n).padStart(2, '0')}`
    const parentWithRows = row(c, kinds, 'A parent', at(20))
    row(c, parentWithRows, 'A child', 'a0')
    const numberWithRows = row(c, kinds, '7', at(21))
    row(c, numberWithRows, 'A child', 'a0')
    const linkWithRows = row(c, kinds, `[[id:${PERSON}][Ana]]`, at(22))
    row(c, linkWithRows, 'A child', 'a0')
    const nodes: Record<string, string> = {
      number: row(c, kinds, '42', at(1)),
      negative: row(c, kinds, '-3.5', at(2)),
      spaced: row(c, kinds, '1 000', at(3)),
      bold: row(c, kinds, '*12*', at(4)),
      date: row(c, kinds, '<2026-12-10 Thu>', at(5)),
      'text with a date': row(c, kinds, 'Meet <2026-12-10 Thu>', at(6)),
      true: row(c, kinds, 'TRUE', at(7)),
      false: row(c, kinds, 'false', at(8)),
      'bold true': row(c, kinds, '*TRUE*', at(9)),
      text: row(c, kinds, 'Some words', at(10)),
      empty: row(c, kinds, '', at(11)),
      formula: row(c, kinds, 'Sum =1+2', at(12)),
      'link row': row(c, kinds, `[[id:${PERSON}][Ana]]`, at(13)),
      'web link with a number': row(c, kinds, '[[https://example.com][12]]', at(14)),
      'web link with true': row(c, kinds, '[[https://example.com][TRUE]]', at(15)),
      'a time': row(c, kinds, '12:30', at(16)),
      'dotted digits': row(c, kinds, '1.2.3', at(17)),
      'a parent': parentWithRows,
      'a number with rows': numberWithRows,
      'a link row with rows': linkWithRows,
      'a search node': SEARCH,
      'a project': PROJECT,
    }
    // Kept by the prefilter and left out by the cell: a text holding a date stamp,
    // digits that read as no number, a row that is one link with rows in a list place.
    const wider = new Set(['text with a date', 'a time', 'dotted digits', 'a link row with rows'])
    const ctx = await opened()
    const read = ctx.formulas?.cellsOf(ctx, Object.values(nodes), { values: false })
    let fitting = 0
    const hidden: string[] = []
    const unexplained: string[] = []
    for (const slot of PLACES) {
      const admitted = new Set(
        db
          .prepare(`SELECT b.id FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND ${formulaFitSql(slot, 'b')}`)
          .pluck()
          .all(JSON.stringify(Object.values(nodes))) as string[],
      )
      for (const [name, id] of Object.entries(nodes)) {
        const node = read?.get(id)
        if (node === null || node === undefined) throw new Error(`${name} wasn't read`)
        const fits = fitAs(node.fit, slot) !== null
        const where = `${name} in ${JSON.stringify(slot)}`
        if (fits) fitting++
        if (fits && !admitted.has(id)) hidden.push(where)
        if (!fits && admitted.has(id) && !wider.has(name)) unexplained.push(where)
      }
    }
    expect(hidden).toEqual([])
    expect(unexplained).toEqual([])
    // Every kind fits somewhere: the walk is no empty check.
    expect(fitting).toBeGreaterThan(Object.keys(nodes).length * 2)
  })
})
