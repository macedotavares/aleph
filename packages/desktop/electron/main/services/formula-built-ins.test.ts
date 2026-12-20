// The built-in column `@day`, which DAYOF reads (FX6,
// docs/plans/fx6-nodes-and-lists.md D16, D17, D23, `formula-built-ins.ts`),
// over an invented choir: two days of the Calendar holding rehearsal rows
// that mention a singer, one of them three levels under its day, a programme
// placed in a day with two pieces under it, and a note under no day.
//
// What is held: a node's day is the nearest Calendar day above its first
// place, read in one statement; a node under no day, a day and a month sit in
// none; the Library and a later place are no first place; a node gone or in
// the Trash is `#REF!`; the walk records the nodes it passed and the day it
// reached. Across a kept list the column equals a read a node, by placements
// and by blocks; a row moved goes stale alone and a page moved makes every
// row under it stale, with no statement; a change set naming a day the walks
// reached does the same (Aleph writes no day's heading again, a file edited
// outside it can); a change set naming nothing of the column leaves it as it
// is; a long column is filled in slices and lands; every built-in id has a
// reader.
//
// Then the formulas, each kept value held to a keeper built from scratch
// after every write: DAYOF of THIS, of PARENT and across SIBLINGS and REFS
// follow a row moved to another day, the page above moved, a referrer
// trashed and restored and the page above a formula moved into a day, with
// the lists short and with them past the keeper's lengths, read late, the
// days filled in slices; a linked node's day is `#REF!` while it is in the
// Trash; and DAYOF(THIS) is worked out for a property across a list, in a
// sentence and for the picker, which keeps nothing.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import {
  FORMULA_BUILT_IN_FIELDS,
  FORMULA_ERRORS,
  FORMULA_KIND,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  dayBlockId,
  formatOrgLink,
  formulaCellKey,
  formulaSourceKey,
  inlineCellKey,
  monthBlockId,
  yearBlockId,
  type FormulaValue,
  type KeptFormula,
} from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/org'
import { counted } from '../../../test-support/counted.js'
import { heading } from '../../../test-support/org-headings.js'
import { storedFormula } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { createFieldFormula } from './field-formula.js'
import { builtInOf, builtInsMoved, dayOf } from './formula-built-ins.js'
import { CELL_VALUE } from './formula-cells.js'
import { ASK, rowHash, type FieldColumn, type KeptList } from './formula-columns.js'
import { readGraphColumns } from './formula-graph-lists.js'
import { FormulaKeeper } from './formula-kept.js'
import { readFormulas, readListColumns, readRowBlock } from './formula-world.js'
import { createPlacement, movePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { setBlockKind } from './search.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'

const id = (n: number) => `01b2fa00-0000-7a00-a000-${n.toString(16).padStart(12, '0')}`
const CHOIR = id(1)
const MARTA = id(2)
const LOOSE = id(3)
const SCORES = id(4)
const ALTOS = id(5)
const REHEARSAL = id(10)
const AGENDA = id(11)
const PIECES = id(12)
const SOLO = id(13)
const PROGRAMME = id(14)
const OPENING = id(15)
const CLOSING = id(16)
const CONCERT = id(20)
const FORMULA = id(30)
const FILED = id(31)
const HELD = id(40)

const YEAR = yearBlockId(2026)
const MARCH = monthBlockId(2026, 3)
const APRIL = monthBlockId(2026, 4)
const MARCH_12 = dayBlockId(2026, 3, 12)
const APRIL_2 = dayBlockId(2026, 4, 2)

const marta = formatOrgLink(MARTA, 'Marta')
const DAY = FORMULA_BUILT_IN_FIELDS.day
const refs = (of: string) => formulaSourceKey({ kind: 'refs', of })
const descendants = (of: string) => formulaSourceKey({ kind: 'descendants', of })

/**
 * The choir's page holds Marta, a note that mentions her, the scores and the
 * altos. 12 March holds a rehearsal that mentions her, an agenda with a solo
 * for her three levels down, and the programme with its two pieces; 2 April
 * holds the concert. A node filed in the Library, a property, and one
 * formula, so the keeper hears every change set.
 */
const SOURCE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Library', LIBRARY_BLOCK_ID) +
  heading(3, 'A filed score', FILED) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Choir', CHOIR) +
  heading(4, 'Marta', MARTA) +
  heading(4, `A loose note about ${marta}`, LOOSE) +
  heading(4, 'Scores', SCORES) +
  heading(4, 'Altos', ALTOS) +
  heading(3, storedFormula('=1+1'), FORMULA, ':KIND: formula\n') +
  heading(2, 'Calendar', DAYS_BLOCK_ID) +
  heading(3, '2026', YEAR) +
  heading(4, '2026-03 March', MARCH) +
  heading(5, '2026-03-12 Thursday', MARCH_12) +
  heading(6, `Rehearsal with ${marta}`, REHEARSAL) +
  heading(6, 'Agenda', AGENDA) +
  heading(7, 'Pieces', PIECES) +
  heading(8, `A solo for ${marta}`, SOLO) +
  heading(6, 'Programme', PROGRAMME) +
  heading(7, 'Opening piece', OPENING) +
  heading(7, 'Closing piece', CLOSING) +
  heading(4, '2026-04 April', APRIL) +
  heading(5, '2026-04-02 Thursday', APRIL_2) +
  heading(6, `Concert with ${marta}`, CONCERT) +
  heading(2, 'Tags', TAGS_BLOCK_ID) +
  heading(2, 'Properties', PROPERTIES_BLOCK_ID) +
  heading(3, 'Held', HELD, ':TYPE: free\n')

const date = (day: string): FormulaValue => ({ kind: 'date', day })
const EMPTY: FormulaValue = { kind: 'empty' }

let dir: string
let db: Database
let plain: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-built-ins-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  plain = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const record = () => ({ placed: new Set<string>(), holders: new Set<string>() })

/** A node's day, read alone. */
const day = (node: string) => dayOf(plain, node, record())

/** The placement of `block` under `parent`. */
const place = (block: string, parent: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string

describe('the Calendar day a node sits in (D17)', () => {
  it('is the day a row sits in, and the day three levels above a row', () => {
    expect(day(REHEARSAL)).toEqual(date('2026-03-12'))
    expect(day(SOLO)).toEqual(date('2026-03-12'))
    expect(day(PIECES)).toEqual(date('2026-03-12'))
    expect(day(CONCERT)).toEqual(date('2026-04-02'))
  })

  it('is empty under no day, and for a day, a month and the Calendar, which sit in none', () => {
    for (const node of [LOOSE, CHOIR, MARCH_12, MARCH, YEAR, DAYS_BLOCK_ID, HOME_BLOCK_ID, ROOT_BLOCK_ID, FILED]) expect(day(node), node).toEqual(EMPTY)
  })

  it('is `#REF!` for a node gone or in the Trash, the rows under it with it', () => {
    expect(day(id(999))).toEqual(FORMULA_ERRORS.trashed)
    trashBlock(plain, AGENDA)
    for (const node of [AGENDA, PIECES, SOLO]) expect(day(node), node).toEqual(FORMULA_ERRORS.trashed)
    expect(day(REHEARSAL)).toEqual(date('2026-03-12'))
  })

  it('follows the first place: a later place in a day, and the Library, are none', () => {
    createPlacement(plain, LOOSE, APRIL_2, positionAfterLast(db, APRIL_2))
    expect(day(LOOSE)).toEqual(EMPTY)
    // A node filed in the Library and placed in a day sits in that day.
    createPlacement(plain, FILED, APRIL_2, positionAfterLast(db, APRIL_2))
    expect(day(FILED)).toEqual(date('2026-04-02'))
    // The first place gone to the Trash, the next one is the first.
    trashBlock(plain, CHOIR)
    expect(day(LOOSE)).toEqual(date('2026-04-02'))
  })

  it('moves with a row, and with the page above it', () => {
    movePlacement(plain, place(REHEARSAL, MARCH_12), APRIL_2, positionAfterLast(db, APRIL_2))
    expect(day(REHEARSAL)).toEqual(date('2026-04-02'))
    movePlacement(plain, place(AGENDA, MARCH_12), APRIL_2, positionAfterLast(db, APRIL_2))
    expect(day(SOLO)).toEqual(date('2026-04-02'))
    movePlacement(plain, place(AGENDA, APRIL_2), CHOIR, positionAfterLast(db, CHOIR))
    expect(day(SOLO)).toEqual(EMPTY)
  })

  it('is read in one statement, and records the nodes its walk passed and the day it reached', () => {
    const deep = record()
    const read = counted(db, () => dayOf(plain, SOLO, deep))
    expect(read.runs).toBe(1)
    expect([...deep.placed].sort()).toEqual([SOLO, PIECES, AGENDA, MARCH_12].sort())
    expect([...deep.holders].sort()).toEqual([SOLO, MARCH_12].sort())

    const none = record()
    expect(counted(db, () => dayOf(plain, LOOSE, none)).runs).toBe(1)
    expect([...none.placed].sort()).toEqual([LOOSE, CHOIR, HOME_BLOCK_ID].sort())
    expect([...none.holders]).toEqual([LOOSE])
  })

  it('has a reader for every built-in id', () => {
    for (const def of Object.values(FORMULA_BUILT_IN_FIELDS)) expect(builtInOf(plain, def, REHEARSAL, record()), def).not.toEqual(FORMULA_ERRORS.fieldGone)
    expect(builtInOf(plain, '@nothing', REHEARSAL, record())).toEqual(FORMULA_ERRORS.fieldGone)
  })
})

/**
 * The index with a keeper beside it, each change set given to it as the
 * session's drain gives them; `held` are the lists it keeps, as a formula
 * reading them would. `step` gives the statements the keeper ran for the
 * change set.
 */
async function session(held: readonly string[], limits: { thread?: number } = {}) {
  const changes = new ChangeSets(db)
  changes.install()
  const keeper = new FormulaKeeper({ limits })
  const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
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
  const step = (): number => {
    const body = changes.drain()
    if (body === null) throw new Error('the write named nothing')
    return counted(db, () => keeper.take(ctx, { ...body, results: [] })).runs
  }
  /** The list's `@day` column, its stale rows filled as far as they go now. */
  const column = (key: string): FieldColumn => keeper.builtIn(ctx, list(key), DAY)
  return { ctx, keeper, step, list, column }
}

/** A column's rows as values; null for a stale row. */
function valuesOf(column: FieldColumn): Array<FormulaValue | null> {
  return Array.from({ length: column.length }, (_, i) => {
    const got = column.cellAt(i)
    if (got === null || got === ASK) return null
    return got.cell.kind === CELL_VALUE ? got.cell.value : EMPTY
  })
}

/** Each row's day as a read of its node alone gives it. */
function daysOf(list: KeptList): FormulaValue[] {
  return Array.from(list.rowids, (rowid) => day(readRowBlock(db, list.byBlock, rowid) ?? ''))
}

describe('`@day` across a kept list (D23)', () => {
  it('holds each row’s day, by placements for a node’s rows and by blocks for a graph list, each filled in one statement', async () => {
    const keys = [MARCH_12, refs(MARTA), descendants(DAYS_BLOCK_ID), CHOIR]
    const s = await session(keys)
    for (const key of keys) {
      const list = s.list(key)
      const filled = counted(db, () => s.column(key))
      expect(filled.runs, key).toBe(1)
      expect(filled.result.stale, key).toBe(0)
      expect(valuesOf(filled.result), key).toEqual(daysOf(list))
      // Read again, it is the column kept: no statement.
      expect(counted(db, () => s.column(key)).runs, key).toBe(0)
    }
    expect(valuesOf(s.column(MARCH_12))).toEqual([date('2026-03-12'), date('2026-03-12'), date('2026-03-12')])
    expect(s.list(refs(MARTA)).byBlock).toBe(true)
    expect(valuesOf(s.column(refs(MARTA))).filter((v) => v?.kind === 'date')).toHaveLength(3)
    expect(valuesOf(s.column(refs(MARTA))).filter((v) => v?.kind === 'empty')).toHaveLength(1)
    expect(valuesOf(s.column(CHOIR)).every((v) => v?.kind === 'empty')).toBe(true)
  })

  it('makes a row moved to another day stale alone, and reads it again', async () => {
    // The rehearsal is a row of the choir's page too, by a later place: its day is its first place's.
    const s = await session([CHOIR, refs(MARTA)])
    createPlacement(s.ctx, REHEARSAL, CHOIR, positionAfterLast(db, CHOIR))
    s.step()
    const list = s.list(CHOIR)
    const before = valuesOf(s.column(CHOIR))
    expect(before.filter((v) => v?.kind === 'date')).toEqual([date('2026-03-12')])
    s.column(refs(MARTA))

    movePlacement(s.ctx, place(REHEARSAL, MARCH_12), APRIL_2, positionAfterLast(db, APRIL_2))
    s.step()
    // The page's list is not read again: the row is found by its hash.
    const column = list.columns.get(DAY)
    expect(column?.stale).toBe(1)
    expect(counted(db, () => s.column(CHOIR)).runs).toBe(1)
    const after = valuesOf(s.column(CHOIR))
    expect(after).toEqual(daysOf(list))
    expect(after.filter((v, i) => JSON.stringify(v) !== JSON.stringify(before[i]))).toEqual([date('2026-04-02')])
    // A graph list a move touches is read again whole (D19), its column with it.
    expect(valuesOf(s.column(refs(MARTA)))).toEqual(daysOf(s.list(refs(MARTA))))
  })

  it('makes every row under a page stale when the page moves to another day', async () => {
    const keys = [PROGRAMME, descendants(DAYS_BLOCK_ID)]
    const s = await session(keys)
    expect(valuesOf(s.column(PROGRAMME))).toEqual([date('2026-03-12'), date('2026-03-12')])
    s.column(descendants(DAYS_BLOCK_ID))
    movePlacement(s.ctx, place(PROGRAMME, MARCH_12), APRIL_2, positionAfterLast(db, APRIL_2))
    s.step()
    // The list of the page's rows holds no row the change set names: its walk passed the page.
    expect(s.list(PROGRAMME).columns.get(DAY)?.stale).toBe(2)
    expect(valuesOf(s.column(PROGRAMME))).toEqual([date('2026-04-02'), date('2026-04-02')])
    for (const key of keys) expect(valuesOf(s.column(key)), key).toEqual(daysOf(s.list(key)))

    // Out of the Calendar: no day.
    movePlacement(s.ctx, place(PROGRAMME, APRIL_2), CHOIR, positionAfterLast(db, CHOIR))
    s.step()
    expect(valuesOf(s.column(PROGRAMME))).toEqual([EMPTY, EMPTY])
    // And into a day again, by the node at the top of the walk.
    movePlacement(s.ctx, place(PROGRAMME, CHOIR), MARCH_12, positionAfterLast(db, MARCH_12))
    s.step()
    expect(valuesOf(s.column(PROGRAMME))).toEqual([date('2026-03-12'), date('2026-03-12')])
  })

  it('stales by hashes alone, with no statement: a row named in places, the column for a node walked or a day reached', async () => {
    const s = await session([PROGRAMME, refs(MARTA)])
    const lists = [s.list(PROGRAMME), s.list(refs(MARTA))]
    const programme = s.column(PROGRAMME)
    const mentions = s.column(refs(MARTA))
    const moved = (changes: { places?: string[]; blocks?: string[] }) =>
      counted(db, () => builtInsMoved(lists, { places: changes.places ?? [], blocks: changes.blocks ?? [] }, rowHash))

    expect(moved({ places: [SCORES], blocks: [SCORES, ALTOS, PROGRAMME, AGENDA] })).toMatchObject({ result: [], runs: 0 })
    expect([programme.stale, mentions.stale]).toEqual([0, 0])

    // A row of one list: that row alone.
    expect(moved({ places: [CONCERT] })).toMatchObject({ result: [refs(MARTA)], runs: 0 })
    expect([programme.stale, mentions.stale]).toEqual([0, 1])
    s.column(refs(MARTA))

    // A node the walks of both passed: the solo sits under the agenda, the pieces under the programme.
    expect(moved({ places: [AGENDA] })).toMatchObject({ result: [refs(MARTA)], runs: 0 })
    expect([programme.stale, mentions.stale]).toEqual([0, mentions.length])
    expect(moved({ places: [PROGRAMME] })).toMatchObject({ result: [PROGRAMME], runs: 0 })
    expect(programme.stale).toBe(2)
    s.column(PROGRAMME)
    s.column(refs(MARTA))

    // The day both reached.
    expect(moved({ blocks: [MARCH_12] }).result.sort()).toEqual([PROGRAMME, refs(MARTA)].sort())
    expect([programme.stale, mentions.stale]).toEqual([2, mentions.length])
    expect(moved({}).result).toEqual([])
  })

  it('leaves the column as it is, at no statement, for a change set that names nothing of it', async () => {
    const s = await session([PROGRAMME])
    const column = s.column(PROGRAMME)
    updateBlock(s.ctx, ALTOS, 'Altos and tenors', null)
    expect(s.step()).toBe(0)
    movePlacement(s.ctx, place(SCORES, CHOIR), CHOIR, positionAfterLast(db, CHOIR))
    expect(s.step()).toBe(0)
    expect(column.stale).toBe(0)
    expect(s.list(PROGRAMME).columns.get(DAY)).toBe(column)
  })

  it('fills a long column in slices: out meanwhile, landed with every row', async () => {
    const s = await session([descendants(DAYS_BLOCK_ID)], { thread: 3 })
    const list = s.list(descendants(DAYS_BLOCK_ID))
    expect(list.length).toBeGreaterThan(3)
    const column = s.column(descendants(DAYS_BLOCK_ID))
    expect(column.out).toBe(true)
    expect(column.stale).toBe(list.length)
    // Asked again while it is out: the same column, nothing started twice.
    expect(s.column(descendants(DAYS_BLOCK_ID))).toBe(column)
    await s.keeper.settled()
    expect(column.out).toBe(false)
    expect(column.stale).toBe(0)
    expect(valuesOf(column)).toEqual(daysOf(list))
  })

  it('lets a fill go when the keeper is cleared before it lands', async () => {
    const s = await session([descendants(DAYS_BLOCK_ID)], { thread: 3 })
    const column = s.column(descendants(DAYS_BLOCK_ID))
    s.keeper.clear()
    await s.keeper.settled()
    expect(column.stale).toBe(column.length)
  })
})

/**
 * The index with a keeper beside it and every change set given to it, as the
 * session's drain gives them. `short`: the keeper's lengths lowered and its
 * long lists read on a thread that answers late, so a list of seven rows
 * takes the long path and its days are filled in slices.
 */
function formulas(options: { short?: boolean } = {}) {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const late = async <T>(read: T): Promise<T> => {
    await new Promise((resolve) => setImmediate(resolve))
    return read
  }
  const keeper = new FormulaKeeper(
    options.short === true
      ? {
          wholeRows: (parent, mark) => late({ columns: readListColumns(db, parent, mark, rowHash) }),
          graphRows: (key, mark) => late(readGraphColumns(db, key, mark, rowHash)),
          limits: { whole: 3, moved: 4, thread: 6 },
        }
      : {},
  )
  const ctx: Ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    formulas: keeper,
  }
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
  const april = (d: number) => getOrCreateDate(ctx, 2026, 4, d).dayId
  return { ctx, keeper, step, row, formulaRow, april }
}

/** Every live formula's value as a keeper holds it. */
const kept = (keeper: FormulaKeeper): Record<string, KeptFormula | undefined> => Object.fromEntries(readFormulas(db).map(([f]) => [f, keeper.fact(f)]))

/** A keeper opened on the index as it stands, its values worked out. */
async function freshKeeper(): Promise<FormulaKeeper> {
  const fresh = new FormulaKeeper()
  fresh.open(plain)
  await fresh.settled()
  return fresh
}

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })
const dated = (day: string): KeptFormula => ({ value: date(day) })
// A formula whose result is empty shows 0, as an empty cell does.
const NO_DAY = num(0)
const firstPlaceOf = (block: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? ORDER BY created_at, rowid LIMIT 1').pluck().get(block) as string

describe('a formula reading the day a node sits in', () => {
  for (const short of [false, true]) {
    it(`follows a row moved to another day, its page moved, a referrer trashed and restored, and the page above it moved into a day${short ? ' (lists past the keeper’s lengths, read late, the days filled in slices)' : ''}`, async () => {
      const { ctx, keeper, step, row, formulaRow, april } = formulas({ short })
      // Beside the solo, three levels under 12 March.
      const own = formulaRow('=DAYOF(THIS)', 'b', PIECES)
      const parent = formulaRow('=DAYOF(PARENT)', 'c', PIECES)
      const beside = formulaRow('=MAX(DAYOF(SIBLINGS))', 'd', PIECES)
      // Under Marta: the latest and the earliest day among the nodes that name her, and how many of them sit in one.
      const latest = formulaRow('=MAX(DAYOF(REFS(PARENT)))', 'a', MARTA)
      const earliest = formulaRow('=MIN(DAYOF(REFS(PARENT)))', 'b', MARTA)
      const inDays = formulaRow('=COUNT(DAYOF(REFS(PARENT)))', 'c', MARTA)
      // Under the scores, which sit in no day.
      const deep = formulaRow('=DAYOF(PARENT)', 'a', SCORES)
      // A note on her in each of four more days: eight nodes name her, past the short lengths.
      for (const d of [3, 4, 5, 6]) row(`A note on ${marta}`, 'a', april(d))
      step()
      keeper.open(ctx)
      const all = [own, parent, beside, latest, earliest, inDays, deep]
      const read = async () => {
        await keeper.settled()
        expect(kept(keeper)).toEqual(kept(await freshKeeper()))
        return all.map((f) => keeper.fact(f))
      }
      const mar12 = dated('2026-03-12')
      // The loose note names her too, and sits in no day.
      expect(await read()).toEqual([mar12, mar12, mar12, dated('2026-04-06'), mar12, num(7), NO_DAY])

      // The rehearsal moved to another day: the row alone.
      movePlacement(ctx, firstPlaceOf(REHEARSAL), april(20), 'a')
      expect(step()).toContain(latest)
      expect(await read()).toEqual([mar12, mar12, mar12, dated('2026-04-20'), mar12, num(7), NO_DAY])

      // The agenda moved to another day: every row under it, two levels down, and no row the change set names.
      movePlacement(ctx, firstPlaceOf(AGENDA), april(25), 'a')
      expect(step()).toEqual(expect.arrayContaining([own, parent, beside, latest, earliest]))
      const apr25 = dated('2026-04-25')
      expect(await read()).toEqual([apr25, apr25, apr25, apr25, dated('2026-04-02'), num(7), NO_DAY])

      // Out of the Calendar: its rows sit in no day.
      movePlacement(ctx, firstPlaceOf(AGENDA), CHOIR, 'zz')
      expect(step()).toEqual(expect.arrayContaining([own, parent, beside, latest, inDays]))
      expect(await read()).toEqual([NO_DAY, NO_DAY, NO_DAY, dated('2026-04-20'), dated('2026-04-02'), num(6), NO_DAY])

      // A referrer trashed, and restored.
      trashBlock(ctx, REHEARSAL)
      step()
      expect(await read()).toEqual([NO_DAY, NO_DAY, NO_DAY, dated('2026-04-06'), dated('2026-04-02'), num(5), NO_DAY])
      restoreBlock(ctx, REHEARSAL)
      step()
      expect(await read()).toEqual([NO_DAY, NO_DAY, NO_DAY, dated('2026-04-20'), dated('2026-04-02'), num(6), NO_DAY])

      // The choir's page moved into a day: the formula two levels under it reads its parent's day, and so
      // do the rows of the agenda, the solo and the loose note among the nodes that name her.
      movePlacement(ctx, firstPlaceOf(CHOIR), april(9), 'c')
      expect(step()).toEqual(expect.arrayContaining([deep, own, parent, beside, inDays]))
      const apr9 = dated('2026-04-09')
      expect(await read()).toEqual([apr9, apr9, apr9, dated('2026-04-20'), dated('2026-04-02'), num(8), apr9])
    })
  }

  it('is `#REF!` for a linked node that goes to the Trash, and its day again when it returns', async () => {
    const { ctx, keeper, step, formulaRow } = formulas()
    const linked = formulaRow(`=DAYOF(${formatOrgLink(CONCERT, 'Concert')})`, 'z', CHOIR)
    step()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(linked)).toEqual(dated('2026-04-02'))
    trashBlock(ctx, CONCERT)
    expect(step()).toContain(linked)
    expect(keeper.fact(linked)).toEqual({ value: FORMULA_ERRORS.trashed })
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
    restoreBlock(ctx, CONCERT)
    expect(step()).toContain(linked)
    expect(keeper.fact(linked)).toEqual(dated('2026-04-02'))
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })

  it('works DAYOF(THIS) out for a property across a list, in a sentence and for the picker, and follows a page moved', async () => {
    const { ctx, keeper, step, row, formulaRow, april } = formulas()
    // A sentence beside the solo, which says its own day and how many rows beside it sit in one.
    const bodies = { own: 'DAYOF(THIS)', beside: 'COUNT(DAYOF(SIBLINGS))' }
    const said = row(`Held on {=${bodies.own}}, with {=${bodies.beside}} beside`, 'b', PIECES)
    // Each holder's Held is the day it sits in.
    const holders = [REHEARSAL, SOLO, CONCERT]
    for (const holder of holders) addPropertyValue(ctx, { id: fieldRowId(holder, HELD), blockId: holder, propertyId: HELD }, 'some day', null)
    updatePropertyDefinition(ctx, HELD, { setBy: 'formula' })
    const formula = createFieldFormula(ctx, HELD)?.block.id ?? ''
    updateBlock(ctx, formula, storedFormula('=DAYOF(THIS)'), null)
    // The latest of them among the nodes that name Marta: the property across a list read from the graph.
    const latest = formulaRow(`=MAX(REFS(${marta})[${formatOrgLink(HELD, 'Held')}])`, 'z', CHOIR)
    step()
    keeper.open(ctx)
    const keys = [inlineCellKey(said, bodies.own), inlineCellKey(said, bodies.beside), ...holders.map((holder) => formulaCellKey(holder, HELD))]
    const read = async (from: FormulaKeeper) => {
      await from.settled()
      from.inlineFacts(ctx, [{ id: said, content: db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(said) as string }])
      from.valuesOf(ctx, keys)
      await from.settled()
      return [...keys.map((key) => from.valuesOf(ctx, [key])[key]), from.fact(latest)]
    }
    const mar12 = dated('2026-03-12')
    const apr2 = dated('2026-04-02')
    expect(await read(keeper)).toEqual([mar12, num(1), mar12, mar12, apr2, apr2])
    expect(await read(await freshKeeper())).toEqual([mar12, num(1), mar12, mar12, apr2, apr2])

    // The picker works the same bodies out and keeps nothing.
    const before = { sizes: keeper.sizes(), values: kept(keeper) }
    expect(await keeper.preview(ctx, latest, `MAX(DAYOF(REFS(${marta})))`)).toEqual(apr2)
    expect(await keeper.preview(ctx, latest, `COUNT(DAYOF(DESCENDANTS(${formatOrgLink(AGENDA, 'Agenda')})))`)).toEqual(num(3))
    expect(await keeper.preview(ctx, latest, `DAYOF(${formatOrgLink(CONCERT, 'Concert')})-DAYOF(${formatOrgLink(REHEARSAL, 'Rehearsal')})`)).toEqual(num(21))
    expect(await keeper.preview(ctx, latest, 'DAYOF(THIS)')).toEqual(NO_DAY)
    expect(await keeper.preview(ctx, latest, 'DAYOF(SIBLINGS & "")')).toEqual({ value: FORMULA_ERRORS.notNodes })
    expect(keeper.sizes()).toEqual(before.sizes)
    expect(kept(keeper)).toEqual(before.values)

    // The agenda moved to another day: the change set names neither the sentence nor the holder under it.
    movePlacement(ctx, firstPlaceOf(AGENDA), april(28), 'b')
    expect(step()).toEqual(expect.arrayContaining([inlineCellKey(said, bodies.own), latest]))
    const apr28 = dated('2026-04-28')
    expect(await read(keeper)).toEqual([apr28, num(1), mar12, apr28, apr2, apr28])
    expect(await read(await freshKeeper())).toEqual([apr28, num(1), mar12, apr28, apr2, apr28])

    // The solo moved out of the agenda, into the day of the concert.
    movePlacement(ctx, firstPlaceOf(SOLO), APRIL_2, 'c')
    step()
    expect(await read(keeper)).toEqual([apr28, num(0), mar12, apr2, apr2, apr2])
    expect(await read(await freshKeeper())).toEqual([apr28, num(0), mar12, apr2, apr2, apr2])
    expect(kept(keeper)).toEqual(kept(await freshKeeper()))
  })
})
