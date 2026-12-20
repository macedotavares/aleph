// A formula whose result is a list, in the keeper (FX6,
// docs/plans/fx6-nodes-and-lists.md D5, D15, D20, D21,
// `formula-list-results.ts`), over an invented bicycle workshop: a page of
// seventy jobs, each a row holding its minutes, some with Hours; a counter
// page for the formulas that ask; a shelf whose two rows carry a property set
// by a formula.
//
// What is held: a list result is kept as its summary, its length, its first
// 50 values and their nodes' ids, and no item; its counter rises at each
// evaluation, so a change past the first 50 items reaches the formulas that
// read it; a link to a list formula is its list where one value, a list or
// either is taken, and before a property's brackets; a row that is one link
// to it reads the same; the formula asking is no item of the list it reads,
// and the rows above another formula are found again in the list they stand
// in; two list formulas linking each other are `#REF!`; a property's formula
// that gives a list is `#VALUE!`, and one that reads a list formula is worked
// out across a list; a window reads the items a page at a time, the first
// page from the summary with no statement; a preview gives a list and keeps
// nothing. Each kept value is held to a keeper built from scratch after
// every write, with the lists short and with them past the keeper's lengths,
// read late.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import {
  FORMULA_ERRORS,
  FORMULA_KIND,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  formatOrgLink,
  formulaCellKey,
  type FormulaListValue,
  type FormulaValue,
  type KeptFormula,
} from '@aleph/shared'
import { counted } from '../../../test-support/counted.js'
import { heading } from '../../../test-support/org-headings.js'
import { storedFormula } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { createFieldFormula } from './field-formula.js'
import { rowHash } from './formula-columns.js'
import { FormulaKeeper, readFormulaItems } from './formula-kept.js'
import { readFormulas, readListColumns } from './formula-world.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { setBlockKind } from './search.js'
import { fieldRowId } from './tag-fields.js'

const id = (n: number) => `01b2fb00-0000-7a00-a000-${n.toString(16).padStart(12, '0')}`
const WORKSHOP = id(1)
const COUNTER = id(2)
const SHELF = id(3)
const TUBES = id(4)
const SPOKES = id(5)
const HOURS = id(10)
const OPEN_JOBS = id(11)

const hours = formatOrgLink(HOURS, 'Hours')
const openJobs = formatOrgLink(OPEN_JOBS, 'Open jobs')

/** The workshop's page, empty until a test fills it; the counter; the shelf with its two rows; and the two properties. */
const SOURCE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Library', LIBRARY_BLOCK_ID) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Workshop', WORKSHOP) +
  heading(3, 'Counter', COUNTER) +
  heading(3, 'Shelf', SHELF) +
  heading(4, 'Inner tubes', TUBES) +
  heading(4, 'Spokes', SPOKES) +
  heading(2, 'Tags', TAGS_BLOCK_ID) +
  heading(2, 'Properties', PROPERTIES_BLOCK_ID) +
  heading(3, 'Hours', HOURS, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'Open jobs', OPEN_JOBS, ':TYPE: number\n:MULTI: false\n')

let dir: string
let db: Database
let plain: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-list-results-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  plain = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/**
 * The index with a keeper beside it and every change set given to it, as the
 * session's drain gives them. `short`: the keeper's lengths lowered and its
 * long lists read on a thread that answers late.
 */
function workshop(options: { short?: boolean } = {}) {
  const changes = new ChangeSets(db)
  changes.install()
  const late = async <T>(read: T): Promise<T> => {
    await new Promise((resolve) => setImmediate(resolve))
    return read
  }
  const keeper = new FormulaKeeper(
    options.short === true
      ? { wholeRows: (parent, mark) => late({ columns: readListColumns(db, parent, mark, rowHash) }), limits: { whole: 3, moved: 4, thread: 6 } }
      : {},
  )
  const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
  const step = (): string[] => {
    const body = changes.drain()
    return body === null ? [] : keeper.take(ctx, { ...body, results: [] })
  }
  const row = (text: string, at: string, parent: string) => createBlock(ctx, text, null, parent, at).block.id
  /** A row made a formula of `typed`, as the gesture and the typing do. */
  const formulaRow = (typed: string, at: string, parent: string) => {
    const made = row('', at, parent)
    setBlockKind(ctx, made, FORMULA_KIND)
    updateBlock(ctx, made, storedFormula(typed), null)
    return made
  }
  /** Seventy jobs under the workshop, each a row holding its minutes: 1 to 70, in that order. */
  const jobs = () => Array.from({ length: 70 }, (_, i) => row(String(i + 1), `m${String(i).padStart(3, '0')}`, WORKSHOP))
  const setHours = (job: string, value: string) => addPropertyValue(ctx, { id: fieldRowId(job, HOURS), blockId: job, propertyId: HOURS }, value, null)
  return { ctx, keeper, step, row, formulaRow, jobs, setHours }
}

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })
const numbers = (from: number, to: number): FormulaValue[] => Array.from({ length: to - from + 1 }, (_, i) => ({ kind: 'number', value: from + i }))
const link = (to: string) => formatOrgLink(to, 'A link')

/** A kept value without a list's counter, which no two evaluations share. */
function sansRev(fact: KeptFormula | undefined): unknown {
  return fact !== undefined && 'value' in fact && fact.value.kind === 'list' ? { value: { ...fact.value, rev: 0 } } : fact
}

/** Every live formula's value as a keeper holds it, each list without its counter. */
const kept = (keeper: FormulaKeeper): Record<string, unknown> => Object.fromEntries(readFormulas(db).map(([f]) => [f, sansRev(keeper.fact(f))]))

/** A keeper opened on the index as it stands, its values worked out. */
async function freshKeeper(): Promise<FormulaKeeper> {
  const fresh = new FormulaKeeper()
  fresh.open(plain)
  await fresh.settled()
  return fresh
}

/** A formula's kept list. */
function listOf(keeper: FormulaKeeper, formula: string): FormulaListValue {
  const fact = keeper.fact(formula)
  if (fact === undefined || 'pending' in fact || fact.value.kind !== 'list') throw new Error(`no list kept: ${JSON.stringify(fact)}`)
  return fact.value
}

describe('a formula whose result is a list, kept (D20, D21)', () => {
  it('is kept as its summary: its length, its first 50 values and their nodes, and no item', async () => {
    const { ctx, keeper, step, formulaRow, jobs } = workshop()
    const all = jobs()
    const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
    const doubled = formulaRow(`=${link(long)} * 2`, 'a', COUNTER)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const list = listOf(keeper, long)
    expect(list).toMatchObject({ kind: 'list', of: 'nodes', length: 60 })
    expect(list.head).toEqual(numbers(11, 60))
    expect(list.nodes).toEqual(all.slice(10, 60))
    // A list of plain values names no node.
    const values = listOf(keeper, doubled)
    expect(values).toMatchObject({ kind: 'list', of: 'values', length: 60 })
    expect(values.nodes).toBeUndefined()
    expect(values.head).toEqual(numbers(11, 60).map((v) => ({ kind: 'number', value: v.kind === 'number' ? v.value * 2 : 0 })))
    // The workshop's rows are kept once, as columns, and no cell: the two lists hold no item.
    expect(keeper.sizes()).toMatchObject({ formulas: 2, lists: 1, cells: 0 })
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })

  it('counts as changed at each evaluation: its counter rises, and a change past its first 50 items reaches the formula that reads it', async () => {
    const { ctx, keeper, step, formulaRow, jobs } = workshop()
    const all = jobs()
    const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
    const sum = formulaRow(`=SUM(${link(long)})`, 'a', COUNTER)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const before = listOf(keeper, long)
    expect(keeper.fact(sum)).toEqual(num(2430))

    // A job under the bar changed: the same items, and the windows hear the list all the same.
    updateBlock(ctx, all[0] ?? '', '2', null)
    expect(step()).toEqual([long])
    const after = listOf(keeper, long)
    expect(after.rev).toBeGreaterThan(before.rev)
    expect({ ...after, rev: 0 }).toEqual({ ...before, rev: 0 })

    // The job past the summary's 50 items: the summary is the same, and the sum follows.
    updateBlock(ctx, all[64] ?? '', '100', null)
    expect(step().sort()).toEqual([long, sum].sort())
    expect({ ...listOf(keeper, long), rev: 0 }).toEqual({ ...before, rev: 0 })
    expect(keeper.fact(sum)).toEqual(num(2465))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })
})

describe('a link to a list formula (D15)', () => {
  for (const short of [false, true]) {
    it(`is its list where a value, a list or either is taken and before a property's brackets, and follows its items${short ? ' (lists past the keeper’s lengths, read late)' : ''}`, async () => {
      const { ctx, keeper, step, row, formulaRow, jobs, setHours } = workshop({ short })
      const all = jobs()
      const job = (minutes: number) => all[minutes - 1] ?? ''
      const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
      const open = link(long)
      setHours(job(5), '9')
      setHours(job(20), '2')
      setHours(job(30), '3.5')
      const count = formulaRow(`=COUNT(${open})`, 'a', COUNTER)
      const sum = formulaRow(`=SUM(${open})`, 'b', COUNTER)
      const twice = formulaRow(`=SUM(${open} * 2)`, 'c', COUNTER)
      const longest = formulaRow(`=COUNT(FILTER(${open}; ${open} > 60))`, 'd', COUNTER)
      const worked = formulaRow(`=SUM(${open}[${hours}])`, 'e', COUNTER)
      const sorted = formulaRow(`=SORT(${open}; 1; -1)`, 'f', COUNTER)
      const own = formulaRow(`=${open}[@${hours}]`, 'g', COUNTER)
      // A row that is one link to the formula reads as the formula does.
      const mention = row(open, 'h', COUNTER)
      const through = formulaRow(`=COUNT(${link(mention)})`, 'i', COUNTER)
      step()
      keeper.open(ctx)
      const asking = [count, sum, twice, longest, worked, through, own]
      const read = async () => {
        await keeper.settled()
        expect(kept(keeper)).toEqual(kept(await freshKeeper()))
        return asking.map((f) => keeper.fact(f))
      }
      expect(await read()).toEqual([num(60), num(2430), num(4860), num(10), num(5.5), num(60), num(0)])
      // The list sorted keeps its nodes: the longest job first.
      expect(listOf(keeper, sorted)).toMatchObject({ of: 'nodes', length: 60 })
      expect(listOf(keeper, sorted).nodes?.slice(0, 3)).toEqual([job(70), job(69), job(68)])
      expect(listOf(keeper, sorted).head.slice(0, 3)).toEqual(numbers(70, 70).concat(numbers(69, 69), numbers(68, 68)))

      // A short job grows past the bar: it joins the list, its hours with it.
      updateBlock(ctx, job(5), '50', null)
      expect(step()).toEqual(expect.arrayContaining([long, count, sum, twice, worked, sorted, through]))
      expect(await read()).toEqual([num(61), num(2480), num(4960), num(10), num(14.5), num(61), num(0)])

      // An item's hours change: the property read across the items follows. The list was worked out again, and so
      // counts as changed with the list that sorts it; the numbers that read it stand.
      setHours(job(40), '1')
      expect(step().sort()).toEqual([long, sorted, worked].sort())
      expect(await read()).toEqual([num(61), num(2480), num(4960), num(10), num(15.5), num(61), num(0)])

      // A job past the first 50 items shrinks under the bar: it leaves.
      updateBlock(ctx, job(66), '6', null)
      expect(step()).toEqual(expect.arrayContaining([long, count, sum, longest]))
      expect(await read()).toEqual([num(60), num(2414), num(4828), num(9), num(15.5), num(60), num(0)])
    })
  }

  it('leaves the formula asking out of the list it reads, and finds the rows above another formula in the list they stand in', async () => {
    const { ctx, keeper, step, row, formulaRow, jobs, setHours } = workshop()
    const all = jobs()
    setHours(all[2] ?? '', '4')
    setHours(all[68] ?? '', '1.5')
    // Every row beside the first, the asking formula's own among them, past the first 50.
    const beside = formulaRow('=SIBLINGS', 'a', WORKSHOP)
    const asking = formulaRow(`=SUM(${link(beside)}) * 1000 + SUM(${link(beside)}[${hours}])`, 'z', WORKSHOP)
    // The rows above a formula of the counter: two numbers, one with hours.
    const four = row('4', 'a', COUNTER)
    row('6', 'b', COUNTER)
    const earlier = formulaRow('=ABOVE', 'c', COUNTER)
    row('9', 'd', COUNTER)
    const below = formulaRow(`=SUM(${link(earlier)}) * 1000 + SUM(${link(earlier)}[${hours}])`, 'e', COUNTER)
    const elsewhere = formulaRow(`=COUNT(FILTER(${link(earlier)}; ${link(earlier)} > 5)) * 1000 + SUM(${link(earlier)}[${hours}])`, 'a', SHELF)
    setHours(four, '0.5')
    step()
    keeper.open(ctx)
    await keeper.settled()
    // 1 to 70 is 2,485, and the hours are 5.5: the asking formula's own row is no item.
    expect(keeper.fact(asking)).toEqual(num(2_485_005.5))
    expect(listOf(keeper, beside)).toMatchObject({ of: 'nodes', length: 71 })
    expect(listOf(keeper, earlier)).toMatchObject({ of: 'nodes', length: 2, nodes: [four, expect.any(String)] })
    expect(keeper.fact(below)).toEqual(num(10_000.5))
    expect(keeper.fact(elsewhere)).toEqual(num(1_000.5))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))

    // A row above changes: both follow.
    updateBlock(ctx, four, '7', null)
    expect(step()).toEqual(expect.arrayContaining([earlier, below, elsewhere]))
    expect(keeper.fact(below)).toEqual(num(13_000.5))
    expect(keeper.fact(elsewhere)).toEqual(num(2_000.5))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })

  it('is `#REF!` for two list formulas that link each other, and for the formula that reads one', async () => {
    const { ctx, keeper, step, row, formulaRow } = workshop()
    const first = row('', 'a', COUNTER)
    const second = row('', 'b', COUNTER)
    for (const made of [first, second]) setBlockKind(ctx, made, FORMULA_KIND)
    updateBlock(ctx, first, storedFormula(`=FILTER(${link(second)}; ${link(second)} > 1)`), null)
    updateBlock(ctx, second, storedFormula(`=SORT(${link(first)})`), null)
    const reader = formulaRow(`=SUM(${link(first)})`, 'a', WORKSHOP)
    // A bench with two rows of numbers, for the second to sort once it reads the first no more.
    const bench = row('Bench', 'c', HOME_BLOCK_ID)
    row('3', 'a', bench)
    row('0', 'b', bench)
    step()
    keeper.open(ctx)
    await keeper.settled()
    for (const formula of [first, second, reader]) expect(keeper.fact(formula), formula).toEqual({ value: FORMULA_ERRORS.cycle })
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))

    // The second links the first no more: the cycle is gone, with every value it held.
    updateBlock(ctx, second, storedFormula(`=SORT(${link(bench)})`), null)
    expect(step().sort()).toEqual([first, second, reader].sort())
    await keeper.settled()
    expect(listOf(keeper, second)).toMatchObject({ of: 'nodes', length: 2, head: [0, 3].map((value) => ({ kind: 'number', value })) })
    expect(listOf(keeper, first)).toMatchObject({ of: 'nodes', length: 1, head: numbers(3, 3) })
    expect(keeper.fact(reader)).toEqual(num(3))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })
})

describe('a property’s formula and a list (D5, D15)', () => {
  it('is `#VALUE!` when it gives a list, and reads a list formula for each node across a list', async () => {
    const { ctx, keeper, step, formulaRow, jobs } = workshop()
    const all = jobs()
    const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
    for (const holder of [TUBES, SPOKES]) addPropertyValue(ctx, { id: fieldRowId(holder, OPEN_JOBS), blockId: holder, propertyId: OPEN_JOBS }, '0', null)
    updatePropertyDefinition(ctx, OPEN_JOBS, { setBy: 'formula' })
    const formula = createFieldFormula(ctx, OPEN_JOBS)?.block.id ?? ''
    updateBlock(ctx, formula, storedFormula(`=${link(long)}`), null)
    const across = formulaRow(`=SUM(${link(SHELF)}[${openJobs}])`, 'a', COUNTER)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const keys = [TUBES, SPOKES].map((holder) => formulaCellKey(holder, OPEN_JOBS))
    const cells = (from: FormulaKeeper) => keys.map((key) => from.valuesOf(ctx, [key])[key])
    expect(cells(keeper)).toEqual([{ value: FORMULA_ERRORS.listAsValue }, { value: FORMULA_ERRORS.listAsValue }])
    expect(keeper.fact(across)).toEqual({ value: FORMULA_ERRORS.listAsValue })
    expect(cells(await freshKeeper())).toEqual(cells(keeper))

    // The property counts the list: each node's cell, and the column across the shelf.
    updateBlock(ctx, formula, storedFormula(`=COUNT(${link(long)})`), null)
    step()
    await keeper.settled()
    expect(cells(keeper)).toEqual([num(60), num(60)])
    expect(keeper.fact(across)).toEqual(num(120))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))

    // A job joins the list: the cells and the column follow.
    updateBlock(ctx, all[4] ?? '', '50', null)
    expect(step()).toEqual(expect.arrayContaining([long, across, ...keys]))
    expect(cells(keeper)).toEqual([num(61), num(61)])
    expect(keeper.fact(across)).toEqual(num(122))
    expect(cells(await freshKeeper())).toEqual(cells(keeper))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })
})

describe('a window reading a list’s items (D20)', () => {
  it('reads the first page from the summary with no statement, and the pages past it with the formula worked out again', async () => {
    const { ctx, keeper, step, formulaRow, jobs } = workshop()
    const all = jobs()
    const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
    const doubled = formulaRow(`=${link(long)} * 2`, 'a', COUNTER)
    const one = formulaRow(`=COUNT(${link(long)})`, 'b', COUNTER)
    // Nothing is read before an open.
    expect(keeper.readItems(ctx, long, 0, 50)).toEqual({ pending: true })
    step()
    keeper.open(ctx)
    await keeper.settled()
    const sizes = keeper.sizes()

    const first = counted(db, () => keeper.readItems(ctx, long, 0, 50))
    expect(first.result).toEqual({ of: 'nodes', total: 60, ids: all.slice(10, 60) })
    expect(first.runs).toBe(0)
    expect(keeper.readItems(ctx, long, 10, 5)).toEqual({ of: 'nodes', total: 60, ids: all.slice(20, 25) })

    // Past the summary: the formula worked out again, which reads its parent, and its nodes read in one statement.
    const second = counted(db, () => keeper.readItems(ctx, long, 50, 50))
    expect(second.result).toEqual({ of: 'nodes', total: 60, ids: all.slice(60, 70) })
    expect(second.runs).toBe(2)
    expect(keeper.readItems(ctx, long, 45, 10)).toEqual({ of: 'nodes', total: 60, ids: all.slice(55, 65) })
    expect(keeper.readItems(ctx, long, 60, 50)).toEqual({ of: 'nodes', total: 60, ids: [] })
    expect(keeper.readItems(ctx, long, -5, 2)).toEqual({ of: 'nodes', total: 60, ids: all.slice(10, 12) })

    // Plain values, by the page.
    expect(keeper.readItems(ctx, doubled, 0, 3)).toEqual({ of: 'values', total: 60, values: numbers(22, 26).filter((_, i) => i % 2 === 0) })
    expect(keeper.readItems(ctx, doubled, 58, 10)).toEqual({ of: 'values', total: 60, values: [138, 140].map((value) => ({ kind: 'number', value })) })

    // A formula with one value, and a node that is no formula, have no items.
    expect(keeper.readItems(ctx, one, 0, 50)).toEqual({ of: 'values', total: 0, values: [] })
    expect(keeper.readItems(ctx, WORKSHOP, 0, 50)).toEqual({ of: 'values', total: 0, values: [] })
    expect(readFormulaItems(ctx, long, 59, 5)).toEqual({ of: 'nodes', total: 60, ids: all.slice(69, 70) })
    expect(readFormulaItems(plain, long, 0, 5)).toEqual({ of: 'values', total: 0, values: [] })

    // Nothing is kept of a page, and no value changed.
    expect(keeper.sizes()).toEqual(sizes)
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })

  it('names the rows after a formula that leaves its own row out, and keeps no cell of a row read for a page', async () => {
    const { ctx, keeper, step, row, formulaRow, jobs } = workshop()
    const all = jobs()
    // The last row names the first job: its value is that job's.
    const mention = row(link(all[0] ?? ''), 'n', WORKSHOP)
    // The first row of the workshop: every row after it is an item.
    const beside = formulaRow('=SIBLINGS', 'a', WORKSHOP)
    const doubled = formulaRow(`=${link(beside)} * 2`, 'a', COUNTER)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const sizes = keeper.sizes()
    expect(keeper.readItems(ctx, beside, 0, 2)).toEqual({ of: 'nodes', total: 71, ids: all.slice(0, 2) })
    expect(keeper.readItems(ctx, beside, 48, 4)).toEqual({ of: 'nodes', total: 71, ids: all.slice(48, 52) })
    expect(keeper.readItems(ctx, beside, 70, 5)).toEqual({ of: 'nodes', total: 71, ids: [mention] })
    expect(keeper.readItems(ctx, doubled, 69, 5)).toEqual({ of: 'values', total: 71, values: [140, 2].map((value) => ({ kind: 'number', value })) })
    expect(keeper.sizes()).toEqual(sizes)
  })
})

describe('a preview that gives a list', () => {
  it('gives a row its list as a summary that names no node, a sentence its list in words, and keeps nothing', async () => {
    const { ctx, keeper, step, row, formulaRow, jobs } = workshop()
    jobs()
    const long = formulaRow('=FILTER(SIBLINGS; SIBLINGS > 10)', 'z', WORKSHOP)
    const asking = formulaRow('=1', 'a', COUNTER)
    const said = row('The long jobs', 'b', COUNTER)
    step()
    keeper.open(ctx)
    await keeper.settled()
    const before = { sizes: keeper.sizes(), values: kept(keeper) }
    const previewed = await keeper.preview(ctx, asking, link(long))
    expect(sansRev('value' in previewed ? previewed : undefined)).toEqual({ value: { kind: 'list', of: 'nodes', length: 60, head: numbers(11, 60), rev: 0 } })
    expect(await keeper.preview(ctx, asking, `COUNT(${link(long)})`)).toEqual(num(60))
    expect(await keeper.preview(ctx, asking, `SUM(SORT(${link(long)}; 1; -1))`)).toEqual(num(2430))
    expect(await keeper.preview(ctx, said, `FILTER(${link(long)}; ${link(long)} > 66)`, true)).toEqual({ value: { kind: 'text', value: '67, 68 and 2 more' } })
    expect(await keeper.preview(ctx, said, `SUM(${link(long)})`, true)).toEqual(num(2430))
    expect(keeper.sizes()).toEqual(before.sizes)
    expect(kept(keeper)).toEqual(before.values)
  })
})
