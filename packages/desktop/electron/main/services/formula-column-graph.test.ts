// A property's formula that reads the graph with THIS (FX6 step 9,
// docs/plans/fx6-nodes-and-lists.md D22; `RowEvaluating` in
// `formula-evaluating.ts`, `ColumnWork.graphStale` in
// `formula-field-columns.ts`), over the invented invoices of FX4's tests
// with visits beside them: rows under Loose that link to an invoice.
//
// What is held: a column of `=COUNTA(REFS(THIS))` across 50 carriers keeps
// no list for a carrier; a link typed in a visit changes one carrier's value
// and works one row out again, found by one statement; a visit's Price typed
// changes `=SUM(REFS(THIS)[Price])` for the invoices it links; a row edited
// deep under a carrier, and one moved to another carrier, change
// `=SUM(DESCENDANTS(THIS))`; LINKS(THIS) and PLACES(THIS) follow the nodes
// they give; a property set by a formula is worked out across the nodes
// naming a carrier, and what its rows read reaches the carrier's column;
// DAYOF across them follows a visit moved and its page moved; no statement
// of the rules runs while no kept column reads the graph. Then a walk types
// links, values and numbers, tags, trashes, restores, moves and clones rows,
// and changes the property's formula among those reading the graph: after
// each write every kept formula and every cell a window reads equals a
// keeper built from scratch. It runs again with the lists past the keeper's
// lengths, read late, and with ids sharing hashes.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, formulaCellKey, formulaSourceKey, type KeptFormula } from '@aleph/shared'
import { counted } from '../../../test-support/counted.js'
import {
  HOME,
  PRICE,
  QTY,
  TOTAL,
  TOTAL_FORMULA,
  NOTE,
  INVOICE,
  LIST,
  INV1,
  INV2,
  LOOSE,
  ONE,
  SUM,
  WHEN,
  P,
  link,
  formula,
  INVOICES,
} from '../../../test-support/invoice-workspace.js'
import { letGo } from '../../../test-support/let-go.js'
import { seeded } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { createFieldFormula } from './field-formula.js'
import { settleAllLabels } from './labels.js'
import type { RowHash } from './formula-columns.js'
import { readFieldRows } from './formula-field-columns.js'
import { readGraphColumns } from './formula-graph-lists.js'
import { FormulaKeeper, type FormulaChanges } from './formula-kept.js'
import { readTagColumns } from './formula-tag-lists.js'
import { readFormulas, readListColumns } from './formula-world.js'
import { createPlacement, movePlacement } from './placement-edits.js'
import { updatePropertyDefinition } from './property-definitions.js'
import { searchResultIds, setBlockKind } from './search.js'
import { SearchKeeper } from './search-kept.js'
import { getSearchQuery } from './search-queries.js'
import { addTag, removeTag } from './tag-edits.js'
import { fieldRowId } from './tag-fields.js'
import { liveTagIdOf } from './tag-lineage.js'
import { addTagProperty } from './tag-schema.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { removeValue } from './value-removal.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-column-graph-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A read done now that answers once the writes made right after have gone, as the search thread's may. */
async function late<T>(read: T): Promise<T> {
  await new Promise((resolve) => setImmediate(resolve))
  return read
}

const searchRows = async (c: Ctx, node: string) => (getSearchQuery(c, node) === null ? null : await searchResultIds(c, node))

/**
 * The index with a keeper beside it and the kept searches before it, each
 * change set given to both as the session's drain gives them. `late`: the
 * keeper's lengths lowered, so its lists and columns take the long paths, and
 * read on a thread that answers late. `hash`: how the keeper hashes ids.
 */
function session(options: { late?: boolean; hash?: RowHash } = {}) {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const searches = new SearchKeeper()
  const hash = options.hash
  const keeper = new FormulaKeeper({
    searchRows,
    ...(options.late === true
      ? {
          limits: { whole: 2, moved: 3, thread: 3 },
          wholeRows: (parent, mark) => late({ columns: readListColumns(db, parent, mark, hash) }),
          tagRows: (tag, mark) => late(readTagColumns(db, tag, mark, hash)),
          fieldRows: (req) => late(readFieldRows(db, req, hash)),
          graphRows: (key, mark) => late(readGraphColumns(db, key, mark, hash)),
        }
      : {}),
    ...(hash === undefined ? {} : { hash }),
  })
  const ctx: Ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    searches,
    formulas: keeper,
  }
  /** The change set the writes made, as the keeper takes it; null when they changed nothing. */
  const drained = (): FormulaChanges | null => {
    const body = changes.drain()
    if (body === null) return null
    const named = searches.take(ctx, body)
    return { ...body, results: [...named.now, ...named.later] }
  }
  const step = (): string[] => {
    const taken = drained()
    return taken === null ? [] : keeper.take(ctx, taken)
  }
  /** The writes' change set taken by the keeper, the statements the keeper ran for it counted: the drain's are not among them. */
  const stepCounted = () => {
    const taken = drained() ?? { blocks: [], places: [], lists: [], results: [] }
    return counted(db, () => keeper.take(ctx, taken))
  }
  return { ctx, keeper, step, stepCounted, drained }
}

/** A hash as weak as can be: every id in one of three. */
const weakHash: RowHash = (at) => at.charCodeAt(at.length - 1) % 3

const elsewhere = (): Ctx => ({ db, requestOrgSync: () => {}, searches: new SearchKeeper() })

async function freshKeeper(): Promise<FormulaKeeper> {
  const fresh = new FormulaKeeper({ searchRows })
  fresh.open(elsewhere())
  await fresh.settled()
  return fresh
}

const formulaIds = () => readFormulas(db).map(([f]) => f)
const live = (sql: string, ...args: string[]) =>
  db
    .prepare(sql)
    .pluck()
    .all(...args) as string[]
const address = (holder: string, def: string) => ({ id: fieldRowId(holder, def), blockId: holder, propertyId: def })
const placementOf = (block: string, parent: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string | undefined
/** The block of a node's first value of a property. */
const valueBlock = (holder: string, def: string) =>
  live(
    'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND bp.property_id = ? ORDER BY v.rowid',
    holder,
    def,
  )[0] ?? ''

/** Each formula's value and each key's, as `keeper` holds them once what reading the keys sent out has landed. */
async function everything(ctx: Ctx, keeper: FormulaKeeper, keys: readonly string[]): Promise<Record<string, KeptFormula | undefined>> {
  keeper.valuesOf(ctx, keys)
  await keeper.settled()
  return { ...Object.fromEntries(formulaIds().map((f) => [f, keeper.fact(f)])), ...keeper.valuesOf(ctx, keys) }
}

const text = (value: string) => ({ value: { kind: 'text', value } })
const num = (value: number) => ({ value: { kind: 'number', value } })
const price = link(PRICE, 'Price')
const qty = link(QTY, 'Qty')
const note = link(NOTE, 'Note')
const refs = (of: string) => formulaSourceKey({ kind: 'refs', of })

/** `n` invoices more under Invoices, each carrying #invoice. */
const invoices = (ctx: Ctx, n: number): string[] =>
  Array.from({ length: n }, (_, k) => {
    const made = createBlock(ctx, `Invoice ${String(k + 3)}`, null, LIST, `z${String(k).padStart(3, '0')}`).block.id
    addTag(ctx, made, 'invoice')
    return made
  })
/** A node made under `parent`, with a Price when one is given. */
const node = (ctx: Ctx, content: string, parent: string, at: string, costs?: string): string => {
  const made = createBlock(ctx, content, null, parent, at).block.id
  if (costs !== undefined) addPropertyValue(ctx, address(made, PRICE), costs, null)
  return made
}
/** A formula row under Home. */
const row = (ctx: Ctx, typed: string, at: string): string => {
  const made = node(ctx, '', HOME, at)
  setBlockKind(ctx, made, FORMULA_KIND)
  updateBlock(ctx, made, formula(typed), null)
  return made
}
/** Every invoice's Total, in the tag's order: the fixture's two, then those made. */
const TOTALS = `=TEXTJOIN("|"; FALSE; ${link(INVOICE, 'invoice')}[${link(TOTAL, 'Total')}])`
const about = (...nodes: string[]) => nodes.map((n) => link(n, 'an invoice')).join(' and ')

// The statements of D22's rules name their ids `src`; a list of who names a node is read by its links' sources; the nodes under one, a level a statement.
const rules = (sources: readonly string[]) => sources.filter((sql) => sql.includes('src(id) AS')).length
const refsRead = (sources: readonly string[]) => sources.filter((sql) => sql.includes('block_links l CROSS JOIN blocks b ON b.id = l.source_id')).length
const levelsRead = (sources: readonly string[]) => sources.filter((sql) => sql.includes('p.parent_id IN (SELECT value FROM json_each(?))')).length

describe('a property’s formula that reads the graph with THIS', () => {
  it('counts who names each of 50 carriers and keeps no list for one; a link typed in a visit works one row out again, found by one statement', async () => {
    const { ctx, keeper, step, stepCounted, drained } = session()
    const made = invoices(ctx, 48)
    updateBlock(ctx, TOTAL_FORMULA, formula('=COUNTA(REFS(THIS))'), null)
    const each = row(ctx, TOTALS, 'zy')
    const visits = [node(ctx, `A visit about ${about(made[0] ?? '')}`, LOOSE, 'va'), node(ctx, `A call about ${about(made[1] ?? '')}`, LOOSE, 'vb')]
    const plain = node(ctx, 'A visit to plan', LOOSE, 'vc')
    // The tag's column alone: the fixture's sum across Invoices would keep a column of its own, worked out row for row beside it.
    trashBlock(ctx, SUM)
    drained()
    keeper.open(ctx)
    await keeper.settled()
    // Invoice 1 is linked by two formulas of the fixture, the first two made by a visit each.
    const counts = (now: Record<number, number>) => text(['2', '0', ...made.map((_, k) => String(now[k] ?? 0))].join('|'))
    expect(keeper.fact(each)).toEqual(counts({ 0: 1, 1: 1 }))
    expect([INV1, INV2, ...made]).toHaveLength(50)
    // A formula of the fixture reads Invoice 1's Total as one node's: that cell is kept as any cell, with its list. No other carrier has one.
    const carriers = [INV2, ...made]
    expect(keeper.keptList(refs(INV1))).toBeDefined()
    for (const carrier of carriers) expect(keeper.keptList(refs(carrier))).toBeUndefined()
    const sizes = JSON.stringify(keeper.sizes())

    // A link typed in the plain visit: one statement finds the row, and one list is read.
    updateBlock(ctx, plain, `A visit about ${about(made[7] ?? '')}`, null)
    let taken = stepCounted()
    expect(taken.result).toContain(each)
    expect(keeper.fact(each)).toEqual(counts({ 0: 1, 1: 1, 7: 1 }))
    expect([rules(taken.sources), refsRead(taken.sources)]).toEqual([1, 1])

    // A word typed in it: its invoice's row is worked out again, to the same value.
    updateBlock(ctx, plain, `A long visit about ${about(made[7] ?? '')}`, null)
    taken = stepCounted()
    expect(taken.result).toEqual([])
    expect([rules(taken.sources), refsRead(taken.sources)]).toEqual([1, 1])

    // A word typed in a node that links nowhere: the statement finds no row.
    const other = node(ctx, 'Elsewhere', HOME, 'zq')
    drained()
    updateBlock(ctx, other, 'Somewhere', null)
    taken = stepCounted()
    expect(taken.result).toEqual([])
    expect([rules(taken.sources), refsRead(taken.sources), taken.runs]).toEqual([1, 0, 1])

    // The link taken out, and a visit in the Trash: each invoice's count follows.
    updateBlock(ctx, plain, 'A visit to plan', null)
    trashBlock(ctx, visits[0] ?? '')
    step()
    expect(keeper.fact(each)).toEqual(counts({ 1: 1 }))
    for (const carrier of carriers) expect(keeper.keptList(refs(carrier))).toBeUndefined()
    expect(JSON.stringify(keeper.sizes())).toBe(sizes)
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
  })

  for (const { slow, weak } of [
    { slow: false, weak: false },
    { slow: true, weak: false },
    { slow: true, weak: true },
  ]) {
    const how = `${slow ? ', lists past the keeper’s lengths, read late' : ''}${weak ? ', ids sharing three hashes' : ''}`
    it(`sums a property of the nodes naming each carrier, and follows a value typed in one of them${how}`, async () => {
      const { ctx, keeper, step } = session({ late: slow, ...(weak ? { hash: weakHash } : {}) })
      const [a, b, c] = invoices(ctx, 3)
      updateBlock(ctx, TOTAL_FORMULA, formula(`=SUM(REFS(THIS)[${price}])`), null)
      const each = row(ctx, TOTALS, 'zy')
      const both = node(ctx, `A visit about ${about(a ?? '', b ?? '')}`, LOOSE, 'va', '4')
      const second = node(ctx, `A call about ${about(b ?? '')}`, LOOSE, 'vb', '5')
      const none = node(ctx, `A letter about ${about(c ?? '')}`, LOOSE, 'vc')
      step()
      keeper.open(ctx)
      const read = async () => {
        await keeper.settled()
        return keeper.fact(each)
      }
      // The formulas that link Invoice 1 hold no Price.
      expect(await read()).toEqual(text('0|0|4|9|0'))
      // The visit's Price as it is typed: its labels follow once the edit ends, so the change set names the value's block and no holder.
      updateBlock(ctx, valueBlock(both, PRICE), '6', null, { labels: 'later' })
      expect(step()).toContain(each)
      expect(await read()).toEqual(text('0|0|6|11|0'))
      // The value's text written with no holder touched, as a load writes a file edited outside: its block stands for its holder.
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('7', valueBlock(both, PRICE))
      expect(step()).toContain(each)
      expect(await read()).toEqual(text('0|0|7|12|0'))
      // A Price given to the letter, the call's taken away, and the visit about the first invoice alone.
      addPropertyValue(ctx, address(none, PRICE), '2', null)
      removeValue(ctx, live('SELECT v.id FROM block_property_values v WHERE v.ref_block_id = ?', valueBlock(second, PRICE))[0] ?? '', false)
      updateBlock(ctx, both, `A visit about ${about(a ?? '')}`, null)
      step()
      expect(await read()).toEqual(text('0|0|7|0|2'))
      expect(await read()).toEqual((await freshKeeper()).fact(each))
      for (const carrier of [a, b, c]) expect(keeper.keptList(refs(carrier ?? ''))).toBeUndefined()
    })
  }

  it('sums what is under each carrier, and follows a row edited deep under one and a row moved to another', async () => {
    const { ctx, keeper, step, stepCounted, drained } = session()
    const [a, b] = invoices(ctx, 2)
    updateBlock(ctx, TOTAL_FORMULA, formula('=SUM(DESCENDANTS(THIS))'), null)
    const each = row(ctx, TOTALS, 'zy')
    const part = node(ctx, '2', a ?? '', 'a')
    const deep = node(ctx, '3', part, 'a')
    node(ctx, '10', b ?? '', 'a')
    // The tag's column alone, as above.
    trashBlock(ctx, SUM)
    drained()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(each)).toEqual(text('0|0|5|10'))
    updateBlock(ctx, deep, '7', null)
    const taken = stepCounted()
    expect(taken.result).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|9|10'))
    // One statement finds the carrier above the row, and its list alone is read again: two levels, since the second says nothing stands under the deep row.
    expect([rules(taken.sources), levelsRead(taken.sources)]).toEqual([1, 2])
    movePlacement(ctx, placementOf(deep, part) ?? '', b ?? '', 'b')
    step()
    expect(keeper.fact(each)).toEqual(text('0|0|2|17'))
    trashBlock(ctx, part)
    step()
    expect(keeper.fact(each)).toEqual(text('0|0|0|17'))
    // A property of the rows under each carrier: a Price typed on the row moved, its block alone named.
    updateBlock(ctx, TOTAL_FORMULA, formula(`=SUM(DESCENDANTS(THIS)[${price}])`), null)
    addPropertyValue(ctx, address(deep, PRICE), '4', null)
    step()
    expect(keeper.fact(each)).toEqual(text('0|0|0|4'))
    updateBlock(ctx, valueBlock(deep, PRICE), '6', null, { labels: 'later' })
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|0|6'))
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
    expect(keeper.keptList(formulaSourceKey({ kind: 'descendants', of: a ?? '' }))).toBeUndefined()
  })

  it('reads a property of the nodes a carrier links to and of the nodes it is placed under, and follows them', async () => {
    const { ctx, keeper, step } = session()
    const [a, b] = invoices(ctx, 2)
    updateBlock(ctx, TOTAL_FORMULA, formula(`=SUM(LINKS(THIS)[${price}])+100*SUM(PLACES(THIS)[${price}])`), null)
    const each = row(ctx, TOTALS, 'zy')
    const shop = node(ctx, 'A shop', HOME, 'zq', '3')
    updateBlock(ctx, a ?? '', `Invoice 3, for ${link(shop, 'a shop')}`, null)
    step()
    keeper.open(ctx)
    await keeper.settled()
    // Invoices holds no Price. The third invoice links to the shop.
    expect(keeper.fact(each)).toEqual(text('0|0|3|0'))
    // The shop's Price as it is typed, the change set naming its block alone.
    updateBlock(ctx, valueBlock(shop, PRICE), '4', null, { labels: 'later' })
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|4|0'))
    // The fourth invoice placed under Loose too, whose Price is 7, typed then as the shop's was.
    createPlacement(ctx, b ?? '', LOOSE, 'zz')
    step()
    expect(keeper.fact(each)).toEqual(text('0|0|4|700'))
    updateBlock(ctx, valueBlock(LOOSE, PRICE), '8', null, { labels: 'later' })
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|4|800'))
    // The shop named by a value of the fourth invoice.
    addPropertyValue(ctx, address(b ?? '', NOTE), '', shop)
    step()
    expect(keeper.fact(each)).toEqual(text('0|0|4|804'))
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
  })

  it('works a property set by a formula out across the nodes naming a carrier, and what those rows read reaches the carrier', async () => {
    const { ctx, keeper, step } = session()
    const [a] = invoices(ctx, 1)
    // Qty is each node's Price and Loose's; Total, the Qty of the nodes naming the invoice.
    updatePropertyDefinition(ctx, QTY, { setBy: 'formula' })
    updateBlock(ctx, createFieldFormula(ctx, QTY)?.block.id ?? '', formula(`=${P}+${link(LOOSE, 'Loose')}[${price}]`), null)
    updateBlock(ctx, TOTAL_FORMULA, formula(`=SUM(REFS(THIS)[${qty}])`), null)
    const each = row(ctx, TOTALS, 'zy')
    const visit = node(ctx, `A visit about ${about(a ?? '')}`, LOOSE, 'va', '4')
    addTag(ctx, visit, 'bill')
    step()
    keeper.open(ctx)
    await keeper.settled()
    // The visit carries #bill, which extends #invoice: it has a Qty, 4 + 7, and a Total of its own, of no one.
    expect(keeper.fact(each)).toEqual(text('0|0|11|0'))
    updateBlock(ctx, valueBlock(visit, PRICE), '5', null)
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|12|0'))
    // Loose's Price, which the visit's Qty reads, is no property of a node naming the invoice.
    updateBlock(ctx, valueBlock(LOOSE, PRICE), '9', null)
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|14|0'))
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
    expect(keeper.keptList(refs(a ?? ''))).toBeUndefined()
  })

  it('follows a formula row among the nodes naming a carrier, whose value changes with no name of it in the change set', async () => {
    const { ctx, keeper, step } = session()
    const [a] = invoices(ctx, 1)
    updateBlock(ctx, TOTAL_FORMULA, formula('=SUM(REFS(THIS))'), null)
    const each = row(ctx, TOTALS, 'zy')
    // The fixture's formulas that link Invoice 1 would read its Total back. This one links the made invoice, and reads Loose's Price, 7.
    trashBlock(ctx, ONE)
    trashBlock(ctx, WHEN)
    row(ctx, `=${link(a ?? '', 'an invoice')}[${price}]+${link(LOOSE, 'Loose')}[${price}]`, 'zx')
    step()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(each)).toEqual(text('0|0|7'))
    updateBlock(ctx, valueBlock(LOOSE, PRICE), '9', null)
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|9'))
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
  })

  it('follows a property’s Set by, which says whether its values name a carrier, on a tag that binds no such property', async () => {
    const { ctx, keeper, step } = session()
    // A client carries #client, which binds Total alone; Loose's Note names the client.
    const client = node(ctx, 'A client', HOME, 'zq')
    addTag(ctx, client, 'client')
    addTagProperty(ctx, 'client', TOTAL)
    updateBlock(ctx, TOTAL_FORMULA, formula('=COUNTA(REFS(THIS))'), null)
    const named = row(ctx, `=SUM(${link(liveTagIdOf(db, 'client') ?? '', 'client')}[${link(TOTAL, 'Total')}])`, 'zy')
    addPropertyValue(ctx, address(LOOSE, NOTE), '', client)
    step()
    keeper.open(ctx)
    await keeper.settled()
    expect(keeper.fact(named)).toEqual(num(1))
    // Set by a formula, Note's values are read no more.
    updatePropertyDefinition(ctx, NOTE, { setBy: 'formula' })
    expect(step()).toContain(named)
    expect(keeper.fact(named)).toEqual(num(0))
    // Set by hand again, written in the millisecond of the last write: no holder's field row changes, so the
    // change set names the definition, and neither Loose nor the client.
    db.prepare('UPDATE property_definitions SET set_by = NULL WHERE id = ?').run(NOTE)
    expect(step()).toContain(named)
    expect(keeper.fact(named)).toEqual(num(1))
    expect(keeper.fact(named)).toEqual((await freshKeeper()).fact(named))
  })

  it('reads the days of the nodes naming a carrier, and follows a visit moved to another day and a page moved with its visit', async () => {
    const { ctx, keeper, step } = session()
    const [a, b] = invoices(ctx, 2)
    const day = (d: number) => getOrCreateDate(ctx, 2026, 4, d).dayId
    const first = node(ctx, 'The month begins', day(1), 'a')
    updateBlock(ctx, TOTAL_FORMULA, formula(`=IF(COUNT(DAYOF(REFS(THIS)))=0; 0; MAX(DAYOF(REFS(THIS)))-DAYOF(${link(first, 'the first')}))`), null)
    const each = row(ctx, TOTALS, 'zy')
    const visit = node(ctx, `A visit about ${about(a ?? '')}`, day(3), 'a')
    const agenda = node(ctx, 'An agenda', day(9), 'a')
    node(ctx, `A point about ${about(b ?? '')}`, agenda, 'a')
    step()
    keeper.open(ctx)
    await keeper.settled()
    // Days past 1 April: the formulas that link Invoice 1 sit in no day.
    expect(keeper.fact(each)).toEqual(text('0|0|2|8'))
    movePlacement(ctx, placementOf(visit, day(3)) ?? '', day(6), 'a')
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|5|8'))
    // The agenda moved: its point names no change set, and the walk to its day passed the agenda.
    movePlacement(ctx, placementOf(agenda, day(9)) ?? '', day(16), 'a')
    expect(step()).toContain(each)
    expect(keeper.fact(each)).toEqual(text('0|0|5|15'))
    expect(keeper.fact(each)).toEqual((await freshKeeper()).fact(each))
  })

  it('runs no statement of the rules while no kept column reads the graph, and one for each kind of list once one does', async () => {
    const { ctx, keeper, step, stepCounted, drained } = session()
    const [a] = invoices(ctx, 1)
    const each = row(ctx, TOTALS, 'zy')
    const visit = node(ctx, `A visit about ${about(a ?? '')}`, LOOSE, 'va')
    drained()
    keeper.open(ctx)
    await keeper.settled()
    const typed = (content: string) => {
      updateBlock(ctx, visit, content, null)
      return stepCounted()
    }
    // Total is Price times Qty: no rule runs.
    expect(rules(typed(`A first visit about ${about(a ?? '')}`).sources)).toBe(0)
    updateBlock(ctx, TOTAL_FORMULA, formula('=COUNTA(REFS(THIS))+COUNTA(LINKS(THIS))'), null)
    step()
    // Invoice 1's Note, a formula, mentions Price: one node it links to, beside the two formulas linking to it.
    expect(keeper.fact(each)).toEqual(text('3|0|1'))
    expect(rules(typed(`A second visit about ${about(a ?? '')}`).sources)).toBe(2)
    // A list read with another node is kept, as any formula's: the rules run for THIS's alone.
    updateBlock(ctx, TOTAL_FORMULA, formula('=COUNTA(REFS(PARENT))'), null)
    step()
    expect(rules(typed(`A third visit about ${about(a ?? '')}`).sources)).toBe(0)
    expect(keeper.keptList(refs(LIST))).toBeDefined()
    updateBlock(ctx, TOTAL_FORMULA, formula(`=${P}+1`), null)
    step()
    expect(rules(typed(`A fourth visit about ${about(a ?? '')}`).sources)).toBe(0)
  })
})

describe('the properties whose formulas read the graph', () => {
  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 150)
  const runs = [
    { seed: 0xf691, slow: false, weak: false },
    { seed: 0xf692, slow: false, weak: false },
    { seed: 0xf693, slow: true, weak: false },
    { seed: 0xf694, slow: true, weak: true },
  ]
  for (const { seed, slow, weak } of runs) {
    const how = `${slow ? ', lists past the keeper’s lengths, read late' : ''}${weak ? ', ids sharing three hashes' : ''}`
    it(`equal a keeper built from scratch reading the same keys, after every write of a ${String(STEPS)}-step walk (seed ${seed.toString(16)}${how})`, async () => {
      const { ctx, keeper, step } = session({ late: slow, ...(weak ? { hash: weakHash } : {}) })
      const random = seeded(seed)
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)] as T
      const at = { n: 0 }
      const pos = (letter: string) => `${letter}${String(at.n).padStart(4, '0')}`
      const made = invoices(ctx, 4)
      const visits = [0, 1, 2, 3].map((k) => node(ctx, `A visit about ${about(made[k] ?? '')}`, LOOSE, `v${String(k)}`, String(k + 1)))
      for (const [k, carrier] of made.entries()) node(ctx, String(k + 2), node(ctx, String(k + 1), carrier, 'a'), 'a')
      const each = row(ctx, TOTALS, 'zy')
      const listed = row(ctx, `=TEXTJOIN("|"; FALSE; ${link(LIST, 'Invoices')}[${link(TOTAL, 'Total')}])`, 'zx')
      const carriers = () =>
        live("SELECT block_id FROM block_tags WHERE tag IN ('invoice', 'bill') AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY block_id")
      /** The rows under the carriers and under those, live: what DESCENDANTS gives. */
      const under = () =>
        live(
          'SELECT p.block_id FROM placements p WHERE p.block_id NOT IN (SELECT block_id FROM trash) AND (p.parent_id IN (SELECT value FROM json_each(?1)) ' +
            'OR p.parent_id IN (SELECT block_id FROM placements WHERE parent_id IN (SELECT value FROM json_each(?1)))) ORDER BY p.block_id',
          JSON.stringify(carriers()),
        ).filter((b) => !formulaIds().includes(b))
      const liveVisits = () => visits.filter((v) => live('SELECT block_id FROM trash WHERE block_id = ?', v).length === 0)
      const anyNode = () => pick([...carriers(), ...liveVisits(), ...under(), LOOSE])
      const valueIds = () => live('SELECT id FROM block_property_values ORDER BY rowid')
      const valueBlocks = () =>
        live(
          'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
            `WHERE bp.property_id IN ('${PRICE}', '${NOTE}') AND v.ref_block_id NOT IN (SELECT block_id FROM trash) ORDER BY v.rowid`,
        ).filter((b) => !formulaIds().includes(b))
      const columns = [
        '=COUNTA(REFS(THIS))',
        `=SUM(REFS(THIS)[${price}])`,
        `=SUM(REFS(THIS)[${qty}])+COUNTA(REFS(THIS; [${note}]))`,
        '=SUM(DESCENDANTS(THIS))',
        `=SUM(DESCENDANTS(THIS)[${price}])+COUNTA(PLACES(THIS))`,
        `=SUM(LINKS(THIS)[${price}])+10*COUNTA(LINKS(THIS))`,
        `=LET(me; THIS; SUM(REFS(me)[${note}])+SUM(PLACES(me)[${price}]))`,
        `=COUNTA(REFS(THIS))+COUNTA(REFS(PARENT))+${P}`,
        `=${P}+1`,
      ]
      const ops: Array<() => void> = [
        // A visit's text typed: its links, and its own value.
        () =>
          updateBlock(
            ctx,
            pick(liveVisits()),
            pick([`A visit about ${about(pick(carriers()))}`, `About ${about(pick(carriers()), pick(carriers()))}`, String(at.n % 9)]),
            null,
          ),
        () => updateBlock(ctx, pick(carriers()), `An invoice for ${link(anyNode(), 'a node')}`, null),
        () => {
          visits.push(node(ctx, `A call about ${about(pick(carriers()))}`, pick([LOOSE, ...carriers(), ...under()]), pos('c'), String(at.n % 5)))
        },
        // A number under a carrier, or deep under one; a row there typed.
        () => node(ctx, String(at.n % 7), pick([...carriers(), ...under()]), pos('r')),
        () => updateBlock(ctx, pick(under()), String(at.n % 11), null),
        // Values typed, added, naming a node, and removed.
        () => updateBlock(ctx, pick(valueBlocks()), String(Math.floor(random() * 40)), null, { labels: pick(['now', 'later']) }),
        () => {
          settleAllLabels(ctx)
        },
        () => addPropertyValue(ctx, address(anyNode(), pick([PRICE, NOTE])), String(at.n % 9), null),
        () => addPropertyValue(ctx, address(anyNode(), NOTE), '', pick(carriers())),
        () => removeValue(ctx, pick(valueIds()), false),
        // A tag added and removed; an invoice made.
        () => addTag(ctx, anyNode(), pick(['invoice', 'bill'])),
        () => removeTag(ctx, pick(carriers()), pick(['invoice', 'bill'])),
        () => {
          addTag(ctx, node(ctx, `Invoice ${String(at.n)}`, LIST, pos('z')), 'invoice')
        },
        // A node to the Trash, and back.
        () => {
          trashBlock(ctx, pick([...liveVisits(), ...under(), ...carriers()]))
        },
        () => restoreBlock(ctx, pick(live('SELECT block_id FROM trash WHERE root_id IS NULL ORDER BY rowid'))),
        // A row moved under another node, and placed under one more.
        () => {
          const moved = pick([...liveVisits(), ...under()])
          const from = live('SELECT parent_id FROM placements WHERE block_id = ?', moved)[0]
          const to = pick([...carriers(), LOOSE])
          const placement = from === undefined ? undefined : placementOf(moved, from)
          if (placement !== undefined && moved !== to) movePlacement(ctx, placement, to, pos('m'))
        },
        () => {
          const placed = pick([...liveVisits(), ...carriers()])
          const to = pick([...carriers(), LOOSE])
          if (placed !== to) createPlacement(ctx, placed, to, pos('p'))
        },
        // The property's formula changed, most often; Qty set by a formula, or by hand.
        () => updateBlock(ctx, TOTAL_FORMULA, formula(pick(columns)), null),
        () => updateBlock(ctx, TOTAL_FORMULA, formula(pick(columns)), null),
        () => {
          updatePropertyDefinition(ctx, QTY, { setBy: pick([null, 'formula']) })
          const made = createFieldFormula(ctx, QTY)
          if (made !== null) updateBlock(ctx, made.block.id, formula(`=${P}+1`), null)
        },
        // Note set by a formula it has none of, and by hand again: its values name their nodes no more, then again.
        () => updatePropertyDefinition(ctx, NOTE, { setBy: pick([null, null, 'formula']) }),
      ]
      updateBlock(ctx, TOTAL_FORMULA, formula(columns[0] ?? ''), null)
      step()
      keeper.open(ctx)
      await keeper.settled()
      const windowKeys = () => [...carriers(), ...liveVisits()].flatMap((h) => [TOTAL, PRICE].map((def) => formulaCellKey(h, def)))
      let changed = 0
      for (at.n = 0; at.n < STEPS; at.n++) {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
        if (step().length > 0) changed++
        await keeper.settled()
        const keys = windowKeys()
        const now = await everything(ctx, keeper, keys)
        const fresh = await freshKeeper()
        expect(now, `step ${String(at.n)}`).toEqual(await everything(elsewhere(), fresh, keys))
        if (at.n % 10 === 9) await letGo()
      }
      // The walk changed values often, and the two formulas that read the column held a value to the end.
      expect(changed).toBeGreaterThan(STEPS / 4)
      expect([keeper.fact(each), keeper.fact(listed)]).not.toContain(undefined)
    }, 240_000)
  }
})
