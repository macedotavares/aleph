// The formulas that wait until writing pauses (backlog #1713,
// docs/plans/formula-item-keystroke.md part 2, `formula-late.ts`), over the
// invented workspace of invoices and a page of takings: three numbers, their
// sum, and a formula giving it twice.
//
// A test says which evaluations are slow and when a second has gone by
// (`late-clock.ts`). What is held: a slow formula a write names keeps its
// value with everything that reads it, and all of them are worked out and
// named once, a second after the last write that named a late one; its own
// text is worked out at once; one worked out early is still named; what makes
// a formula slow or fast again; a late one deleted, in a cycle, at midnight,
// after a rebuild, after an undo, and as the session closes and goes on; the
// slices. Then each reader: the ones outside the windows get the value worked
// out now, the windows' own reads the one they hold. `formula-kept.test.ts`
// walks 300 writes with every formula slow.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, formulaCellKey, inlineCellKey, type KeptFormula } from '@aleph/shared'
import { HOME, INV1, INVOICES, LIST, SUM, TOTAL, id, link } from '../../../test-support/invoice-workspace.js'
import { counted } from '../../../test-support/counted.js'
import { lateClock } from '../../../test-support/late-clock.js'
import { storedFormula } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { runTool } from './connection-tools.js'
import type { Ctx } from './context.js'
import { formulaPreview } from './formula-candidates.js'
import { formulaFieldCandidates } from './formula-field-candidates.js'
import { rowHash } from './formula-columns.js'
import { FormulaKeeper, readFormulaItems } from './formula-kept.js'
import type { LateClock } from './formula-late.js'
import { readLinkFormula } from './formula-link.js'
import { snapshotLists, snapshotListsNow } from './formula-snapshot-reads.js'
import { readListColumns } from './formula-world.js'
import { setBlockKind } from './search.js'
import { restoreBlock, trashBlock } from './trash.js'
import { computedShown } from './view-formulas.js'

/** Invoice 1's Price, 12, which its Total (times 3) and the formulas over the Totals read. */
const PRICE1 = id(30)
const TOTAL1 = formulaCellKey(INV1, TOTAL)
/** The brackets after a link to one node, as the field picker is asked about them. */
const linkTo = (at: string): { readonly link: string } => ({ link: at })
const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-late-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The index with a keeper whose slow formulas wait, each change set given to it as the session's drain gives them. */
function session({ threaded = false } = {}) {
  const changes = new ChangeSets(db)
  changes.install()
  const time = lateClock()
  let asked = 0
  const clock: LateClock = (work, ms) => {
    if (ms > 0) asked++
    return time.late.clock(work, ms)
  }
  const heard: string[][] = []
  const keeper = new FormulaKeeper({
    late: {
      clock,
      get slow() {
        return time.late.slow
      },
    },
    heard: (ids) => heard.push(ids === 'all' ? ['all'] : [...ids].sort()),
    ...(threaded
      ? {
          wholeRows: async (parent: string, mark: '.' | ',') => {
            const columns = readListColumns(db, parent, mark, rowHash)
            await new Promise((resolve) => setImmediate(resolve))
            return { columns }
          },
          limits: { whole: 1, moved: 1, thread: 1 },
        }
      : {}),
  })
  const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
  const step = (): string[] => {
    const body = changes.drain()
    return body === null ? [] : keeper.take(ctx, { ...body, results: [] }).sort()
  }
  const formulaRow = (typed: string, at: string, parent = HOME) => {
    const made = createBlock(ctx, '', null, parent, at).block.id
    setBlockKind(ctx, made, FORMULA_KIND)
    updateBlock(ctx, made, storedFormula(typed), null)
    return made
  }
  return { ctx, keeper, step, time, heard, formulaRow, pauses: () => asked }
}

/** The takings, 1, 2 and 3, with their sum, slow, and twice the sum, fast; opened, the first write that times them made. */
async function takings(options?: { threaded: boolean }) {
  const s = session(options)
  const { ctx, keeper, step, time, heard, formulaRow } = s
  const page = createBlock(ctx, 'Takings', null, HOME, 'za').block.id
  const [first = ''] = ['1', '2', '3'].map((n) => createBlock(ctx, n, null, page, `a${n}`).block.id)
  const sum = formulaRow(`=SUM(${link(page, 'Takings')})`, 'zb')
  const twice = formulaRow(`=${link(sum, 'Sum')}*2`, 'zc')
  step()
  keeper.open(ctx)
  await keeper.settled()
  /** A number typed in the first row, its change set given to the keeper. */
  const type = (n: number) => {
    updateBlock(ctx, first, String(n), null)
    return step()
  }
  // Each formula timed by a write to its own text, its list read already.
  const timed = (slow: number, of: string, typed: string) => {
    time.late.slow = slow
    updateBlock(ctx, of, storedFormula(typed), null)
    step()
  }
  timed(-1, sum, `=SUM(${link(page, 'Takings')})+0`)
  timed(Infinity, twice, `=${link(sum, 'Sum')}*2+0`)
  time.pause()
  time.late.slow = -1
  heard.length = 0
  expect(keeper.fact(sum)).toEqual(num(6))
  expect(keeper.fact(twice)).toEqual(num(12))
  expect(time.waits()).toEqual([])
  return { ...s, page, first, sum, twice, type }
}

describe('a slow formula a write names', () => {
  it('keeps its value, and so does what reads it, until writing pauses; both are named then, once', async () => {
    const { keeper, time, heard, sum, twice, type, pauses } = await takings()
    const before = pauses()
    for (const n of [10, 100, 1000]) expect(type(n)).toEqual([])
    expect(keeper.fact(sum)).toEqual(num(6))
    expect(keeper.fact(twice)).toEqual(num(12))
    // One pause, put off by each write.
    expect(pauses() - before).toBe(3)
    expect(time.waits()).toEqual([1000])
    expect(heard).toEqual([])
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(1005))
    expect(keeper.fact(twice)).toEqual(num(2010))
    expect(heard).toEqual([[sum, twice].sort()])
    expect(time.waits()).toEqual([])
  })

  it('is not put off by a write that names no late formula', async () => {
    const { ctx, keeper, step, time, type, pauses, formulaRow } = await takings()
    const other = createBlock(ctx, '4', null, HOME, 'zd').block.id
    time.late.slow = Infinity
    const live = formulaRow(`=${link(other, 'Four')}*2`, 'ze')
    step()
    type(10)
    const before = pauses()
    updateBlock(ctx, other, '5', null)
    expect(step()).toEqual([live])
    expect(keeper.late.size).toBe(2)
    expect(pauses()).toBe(before)
  })

  it('runs no statement and evaluates nothing in the write’s own pass beyond what the kept list needs', async () => {
    const { ctx, keeper, first, type, sum } = await takings()
    type(10)
    updateBlock(ctx, first, '11', null)
    const live = counted(db, () => keeper.take(ctx, { blocks: [first], places: [], lists: [], results: [] }))
    expect(live.result).toEqual([])
    expect(live.runs).toBeLessThanOrEqual(1)
    expect(keeper.fact(sum)).toEqual(num(6))
  })

  it('is worked out at once when its own text changes, with what reads it', async () => {
    const { ctx, keeper, step, time, sum, twice, type, page } = await takings()
    type(10)
    updateBlock(ctx, sum, storedFormula(`=SUM(${link(page, 'Takings')})+1`), null)
    expect(step()).toEqual([sum, twice].sort())
    expect(keeper.fact(sum)).toEqual(num(16))
    expect(keeper.fact(twice)).toEqual(num(32))
    expect(keeper.late.size).toBe(0)
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(16))
  })

  it('is worked out, and named, when a formula that reads it has its text changed: no value comes from an old one', async () => {
    const { ctx, keeper, step, sum, twice, type, formulaRow } = await takings()
    type(10)
    updateBlock(ctx, twice, storedFormula(`=${link(sum, 'Sum')}*3`), null)
    expect(step()).toEqual([sum, twice].sort())
    expect(keeper.fact(sum)).toEqual(num(15))
    expect(keeper.fact(twice)).toEqual(num(45))
    type(20)
    const made = formulaRow(`=${link(sum, 'Sum')}+1`, 'zd')
    expect(step()).toEqual(expect.arrayContaining([sum, made]))
    expect(keeper.fact(made)).toEqual(num(26))
  })

  it('worked out early by a reader is named in the next turn, what reads it still waiting', async () => {
    const { keeper, time, heard, sum, twice, type } = await takings()
    type(10)
    expect(keeper.factNow(sum)).toEqual(num(15))
    expect(heard).toEqual([])
    time.turn()
    expect(heard).toEqual([[sum]])
    expect(keeper.fact(twice)).toEqual(num(12))
    time.pause()
    expect(heard).toEqual([[sum], [twice]])
    expect(keeper.fact(twice)).toEqual(num(30))
  })

  it('worked out early is named by a write’s own pass when that comes first', async () => {
    const { keeper, time, heard, sum, type } = await takings()
    type(10)
    keeper.factNow(sum)
    expect(type(20)).toEqual([sum])
    // The value it had been worked out to stands, the write that followed waiting.
    expect(keeper.fact(sum)).toEqual(num(15))
    time.turn()
    expect(heard).toEqual([])
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(25))
  })

  it('is live again once an evaluation is fast, and waits again after one is slow', async () => {
    const { keeper, time, sum, twice, type } = await takings()
    type(10)
    time.late.slow = Infinity
    time.pause()
    expect(type(20)).toEqual([sum, twice].sort())
    time.late.slow = -1
    expect(type(30)).toEqual([sum, twice].sort())
    expect(type(40)).toEqual([])
    expect(keeper.fact(sum)).toEqual(num(35))
  })

  it('is no slower for a list it reads for the first time: the next evaluation says', async () => {
    const { ctx, keeper, step, formulaRow } = session()
    const page = createBlock(ctx, 'Takings', null, HOME, 'za').block.id
    const row = createBlock(ctx, '1', null, page, 'a').block.id
    const sum = formulaRow(`=SUM(${link(page, 'Takings')})`, 'zb')
    step()
    keeper.open(ctx)
    await keeper.settled()
    updateBlock(ctx, row, '2', null)
    expect(step()).toEqual([sum])
    updateBlock(ctx, row, '3', null)
    expect(step()).toEqual([])
  })

  it('whose list lands from the thread is named as it lands, waiting or not', async () => {
    const { ctx, keeper, step, page, sum, type } = await takings({ threaded: true })
    type(10)
    expect(keeper.late.size).toBeGreaterThan(0)
    createBlock(ctx, '7', null, page, 'z')
    createBlock(ctx, '8', null, page, 'zz')
    step()
    await keeper.settled()
    keeper.late.settleAll()
    await keeper.settled()
    expect(keeper.fact(sum)).toEqual(num(30))
  })
})

describe('a late formula when the graph moves under it', () => {
  it('deleted, is let go, and what read it is worked out after the pause; restored, it is worked out at once', async () => {
    const { ctx, keeper, step, time, sum, twice, type } = await takings()
    type(10)
    trashBlock(ctx, sum)
    step()
    expect(keeper.fact(sum)).toBeUndefined()
    time.pause()
    expect(keeper.late.size).toBe(0)
    expect(keeper.fact(twice)).not.toEqual(num(12))
    restoreBlock(ctx, sum)
    expect(step()).toEqual(expect.arrayContaining([sum]))
    expect(keeper.fact(sum)).toEqual(num(15))
    time.pause()
    expect(keeper.fact(twice)).toEqual(num(30))
  })

  it('in a cycle, shows it with the others', async () => {
    const { ctx, keeper, step, time, sum, twice, type, page } = await takings()
    type(10)
    updateBlock(ctx, sum, storedFormula(`=SUM(${link(page, 'Takings')})+${link(twice, 'Twice')}`), null)
    step()
    time.pause()
    const cycle = { value: { kind: 'error', code: '#REF!', why: 'cycle' } }
    expect(keeper.fact(sum)).toEqual(cycle)
    expect(keeper.fact(twice)).toEqual(cycle)
    updateBlock(ctx, sum, storedFormula('=4'), null)
    step()
    time.pause()
    expect(keeper.fact(twice)).toEqual(num(8))
  })

  it('put back as it was before the pause, names nothing', async () => {
    const { time, heard, type } = await takings()
    type(10)
    type(1)
    time.pause()
    expect(heard).toEqual([])
  })

  it('reading the clock, is worked out and named at midnight', async () => {
    const { ctx, keeper, step, page, first, formulaRow } = await takings()
    const day = formulaRow(`=IF(SUM(${link(page, 'Takings')})>5; TODAY(); 0)`, 'zd')
    step()
    updateBlock(ctx, first, '2', null)
    step()
    updateBlock(ctx, first, '-20', null)
    step()
    expect(keeper.late.has(day)).toBe(true)
    expect(keeper.midnight(ctx, new Date(2030, 0, 2, 0, 0, 1))).toEqual([day])
    expect(keeper.fact(day)).toEqual(num(0))
    expect(keeper.late.has(day)).toBe(false)
  })

  it('is worked out whole by a rebuild, which names what differs from what the windows hold', async () => {
    const { ctx, keeper, time, heard, sum, twice, type } = await takings()
    type(10)
    // The sum is worked out early and not named yet; twice it still waits.
    keeper.factNow(sum)
    keeper.rebuild(() => ctx)
    await keeper.settled()
    expect(keeper.fact(sum)).toEqual(num(15))
    expect(keeper.fact(twice)).toEqual(num(30))
    expect(heard.flat()).toEqual(expect.arrayContaining([sum, twice]))
    expect(time.waits()).toEqual([])
  })

  it('waits for a large write of your own to end', async () => {
    const { keeper, time, heard, sum, type } = await takings()
    type(10)
    keeper.hold()
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(6))
    expect(time.waits()).toEqual([1000])
    keeper.unhold()
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(15))
    expect(heard).toHaveLength(1)
  })

  it('stops its timers as the session closes, and is worked out if the session goes on', async () => {
    const { keeper, time, heard, sum, twice, type } = await takings()
    type(10)
    keeper.factNow(sum)
    keeper.late.cancel()
    expect(time.waits()).toEqual([])
    keeper.late.goOn()
    expect([...time.waits()].sort()).toEqual([0, 1000])
    time.pause()
    expect(heard.flat().sort()).toEqual([sum, twice].sort())
    // With the index closed, a timer that fires does nothing.
    type(20)
    db.close()
    time.pause()
    expect(keeper.fact(sum)).toEqual(num(15))
    db = openDatabase(dir)
  })
})

describe('the pause', () => {
  it('works the late ones out a slice a turn, one at least in each, and a write between two puts the rest off', async () => {
    const { ctx, keeper, step, time, heard, page, type, formulaRow } = await takings()
    const more = Array.from({ length: 6 }, (_, k) => formulaRow(`=SUM(${link(page, 'Takings')})+${String(k)}`, `ze${String(k)}`))
    step()
    type(5)
    type(10)
    const all = keeper.late.size
    expect(all).toBe(more.length + 2)
    // Each reading of the clock 5 ms after the last: no second piece fits in 8 ms.
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 5))
    keeper.late.goOn()
    const [ms] = time.waits()
    expect(ms).toBe(1000)
    time.pause()
    expect(keeper.late.size).toBe(0)
    expect(heard.length).toBeGreaterThan(3)
    heard.length = 0
    type(20)
    const turns = keeper.late.settleInTurns(() => false)
    expect(keeper.late.size).toBeLessThan(all)
    expect(keeper.late.size).toBeGreaterThan(0)
    await turns
    expect(keeper.late.size).toBe(0)
    expect(ctx.formulas).toBe(keeper)
  })
})

describe('what reads a late formula', () => {
  /** Invoice 1's Price typed, 12 to 29: its Total (times 3), the sum of the Totals and a sentence giving the sum are late. */
  async function invoices() {
    const s = session()
    const { ctx, keeper, step, formulaRow } = s
    const says = createBlock(ctx, `We have {=${link(SUM, 'Sum')}+1} left`, null, HOME, 'zb').block.id
    const said = inlineCellKey(says, `${link(SUM, 'Sum')}+1`)
    // A row that is one link to the sum, which reads as its value.
    const named = createBlock(ctx, link(SUM, 'Sum'), null, HOME, 'zd').block.id
    const list = formulaRow(`=SORT(${link(LIST, 'Invoices')}[${link(TOTAL, 'Total')}]; 1; -1)`, 'zc')
    step()
    keeper.open(ctx)
    await keeper.settled()
    keeper.valuesOf(ctx, [TOTAL1, said])
    // Twice, since a column made or a list read by the first says nothing of the next.
    for (const price of ['11', '12', '11', '12']) {
      updateBlock(ctx, PRICE1, price, null)
      step()
      s.time.pause()
    }
    s.heard.length = 0
    updateBlock(ctx, PRICE1, '29', null)
    expect(step()).toEqual([])
    const text = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(says) as string
    for (const late of [TOTAL1, SUM, said, list]) expect(keeper.late.has(late), late).toBe(true)
    return { ...s, says, said, list, named, text }
  }

  /** What a reader got, to look for the new value in: no id of the workspace holds one. */
  const written = (items: unknown) => JSON.stringify(items)

  it('in a window gets the value it holds, and works nothing out', async () => {
    const { ctx, keeper, says, said, list, named, text } = await invoices()
    const late = keeper.late.size
    // `read_formula_values`: rows' formulas, their properties' and their sentences'.
    expect(keeper.valuesOf(ctx, [SUM, TOTAL1, said, named])).toEqual({ [SUM]: num(36), [TOTAL1]: num(36), [said]: num(37), [named]: num(36) })
    // A row's facts, and a sentence's.
    expect(keeper.fact(list)).toMatchObject({ value: { kind: 'list', head: [{ kind: 'number', value: 36 }, expect.anything()] } })
    expect(Object.values(keeper.inlineFacts(ctx, [{ id: says, content: text }]).get(says) ?? {})).toEqual([num(37)])
    // A list that shows the property, the tip on a link, and the picker's values.
    expect(computedShown(ctx, TOTAL, [INV1]).get(INV1)).toEqual(['36'])
    expect(readLinkFormula(ctx, SUM)?.kept).toEqual(num(36))
    const offered = await formulaFieldCandidates(ctx, SUM, linkTo(INV1), 'Total', true)
    expect(offered.map((f) => [f.id, f.value])).toContainEqual([TOTAL, num(36)])
    expect(keeper.late.size).toBe(late)
  })

  it('through an app gets it worked out', async () => {
    const { ctx, keeper, time, heard, says, list } = await invoices()
    const read = async (node: string) => (await runTool(ctx, 'Claude', 'read_node', { id: node })).text
    expect(JSON.parse(await read(SUM))).toMatchObject({ value: '87' })
    expect(await read(INV1)).toContain('"87"')
    expect(await read(says)).toContain('"88"')
    expect(written(JSON.parse(await read(list)))).toContain('87')
    // And the windows hear of what was worked out for it.
    time.turn()
    expect(heard.flat()).toEqual(expect.arrayContaining([SUM]))
    expect(keeper.fact(SUM)).toEqual(num(87))
  })

  it('for a page of a list’s items gets it worked out: a page and the count beside it are of one value', async () => {
    const { ctx, keeper, list } = await invoices()
    expect(written(readFormulaItems(ctx, list, 0, 50))).toContain('87')
    expect(keeper.late.has(list)).toBe(false)
  })

  it('for a preview in the picker gets it worked out', async () => {
    const { ctx } = await invoices()
    expect(written(await formulaPreview(ctx, HOME, `${link(SUM, 'Sum')}+${link(INV1, 'Invoice 1')}[${link(TOTAL, 'Total')}]`))).toContain('174')
  })

  it('for the phone’s snapshot gets it worked out: in turns, or at once with no time to wait', async () => {
    const turns = await invoices()
    const across = await turns.keeper.fieldsAcross(turns.ctx, [], () => false)
    expect(across).not.toBeUndefined()
    // The snapshot's first read of the formulas: none waits once it is done.
    expect(turns.keeper.late.size).toBe(0)
    expect(turns.keeper.snapshotOf([SUM]).get(SUM)?.value).toBe('87')
    turns.time.turn()
    expect(turns.heard.flat()).toEqual(expect.arrayContaining([SUM, TOTAL1]))
  })

  it.each([
    ['a formula row', (s: Awaited<ReturnType<typeof invoices>>) => s.keeper.snapshotOf([SUM]).get(SUM), '87'],
    ['a sentence', (s: Awaited<ReturnType<typeof invoices>>) => [...s.keeper.inlineSnapshotOf(s.ctx, [s.says]).values()], '88'],
    ['a list', (s: Awaited<ReturnType<typeof invoices>>) => [...snapshotListsNow(s.keeper, s.ctx, [s.list]).values()], '87'],
    ['a property', (s: Awaited<ReturnType<typeof invoices>>) => s.keeper.fieldsNow(s.ctx, [INV1], [TOTAL]), '87'],
  ])('for a write of the snapshot with no time to wait, %s is worked out', async (_, read, value) => {
    const s = await invoices()
    expect(JSON.stringify(read(s))).toContain(value)
  })

  it('for a list the snapshot reads in a turn of its own gets it worked out', async () => {
    const { ctx, keeper, list } = await invoices()
    const read = await snapshotLists(keeper, ctx, [list], () => false)
    expect(written([...(read ?? new Map<string, unknown>()).values()])).toContain('87')
  })

  it('never makes the snapshot’s run wait on writes that go on: what comes late meanwhile is left to its own read', async () => {
    const { ctx, keeper, step } = await invoices()
    let turns = 0
    const run = keeper.late.settleInTurns(() => {
      turns++
      updateBlock(ctx, PRICE1, String(30 + turns), null)
      step()
      return false
    })
    await run
    expect(turns).toBeLessThan(20)
  })
})
