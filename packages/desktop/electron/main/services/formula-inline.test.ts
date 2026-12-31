// The cells of the formulas in sentences (FX5,
// docs/plans/fx5-formulas-in-a-sentence.md 2.12 to 2.16, `formula-inline.ts`),
// on the invented workspace of invoices FX4's tests read: a cell is made when
// a list's read or a window's key asks for it, the keeper works it out and
// marks it stale as it does a formula, and each change set names the keys
// whose values it changed. Each value is held to a keeper opened on the index
// as it stands, reading the same rows. Then what a change set costs: no
// statement for a write that names nothing a formula reads, and one, its
// text, for a write to a row with cells.
//
// Last, over the writer's walk (its clones, moves, trash and restore, text
// edits) with steps that write sentences reading links, CHILDREN, ABOVE, a
// search node and the clock, number rows and formula rows: after each write
// every live sentence's values equal a keeper's opened then, with the lists
// short, and with them past the keeper's lengths and read late.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { CODE_KIND, FORMULA_KIND, formulaCellKey, inlineCellKey, type KeptFormula } from '@aleph/shared'
import {
  BILL,
  COUNTED,
  HOME,
  INV1,
  INV2,
  INVOICE,
  INVOICES,
  LOOSE,
  NOTE,
  P,
  Q,
  QTY,
  TAGSUM,
  TOTAL,
  formula,
  id,
  link,
} from '../../../test-support/invoice-workspace.js'
import { HOME as WALK_HOME, SEARCH, SOURCE, relabelRenameOf, seeded, storedFormula, walkOps } from '../../../test-support/writer-workspace.js'
import { counted } from '../../../test-support/counted.js'
import { letGo } from '../../../test-support/let-go.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addPropertyValue } from './block-properties.js'
import { createBlock, setBlockNote, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper, type FormulaChanges } from './formula-kept.js'
import { readListColumns } from './formula-world.js'
import { movePlacement } from './placement-edits.js'
import { executeSearchQuery, searchResultIds, setBlockKind } from './search.js'
import { SearchKeeper } from './search-kept.js'
import { getSearchQuery } from './search-queries.js'
import { fieldRowId } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { removeValue } from './value-removal.js'

let dir: string
let db: Database

/** The index of each test, loaded from `source`. */
function opened(source: string): void {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-inline-'))
  db = openDatabase(dir)
  loadWorkspace(db, source)
}

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The index with a keeper opened beside it, each change set given to it as the session's drain gives them. */
async function session() {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const searches = new SearchKeeper()
  const heard: Array<readonly string[] | 'all'> = []
  const keeper = new FormulaKeeper({ heard: (ids) => heard.push(ids) })
  const ctx: Ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    searches,
    formulas: keeper,
  }
  const body = (): FormulaChanges => {
    const drained = changes.drain()
    if (drained === null) return { blocks: [], places: [], lists: [], results: [] }
    const named = searches.take(ctx, drained)
    return { ...drained, results: [...named.now, ...named.later] }
  }
  const step = (): string[] => keeper.take(ctx, body())
  keeper.open(ctx)
  await keeper.settled()
  return { ctx, keeper, step, body, heard }
}

const text = (block: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(block) as string
const row = (block: string) => ({ id: block, content: text(block) })
const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })

/** A row's formulas' values as its list's read gives them. */
const facts = (ctx: Ctx, block: string) => ctx.formulas?.inlineFacts(ctx, [row(block)]).get(block)

/** The same from a keeper opened on the index as it stands. */
async function fresh(block: string): Promise<Record<string, KeptFormula> | undefined> {
  const keeper = new FormulaKeeper()
  const ctx: Ctx = { db, requestOrgSync: () => {}, searches: new SearchKeeper(), formulas: keeper }
  keeper.open(ctx)
  await keeper.settled()
  const first = keeper.inlineFacts(ctx, [row(block)])
  await keeper.settled()
  return first.size === 0 ? undefined : keeper.inlineFacts(ctx, [row(block)]).get(block)
}

/** A row under `parent` holding `content`, written as typing writes it. */
function made(ctx: Ctx, content: string, at: string, parent = HOME): string {
  const block = createBlock(ctx, '', null, parent, at).block.id
  updateBlock(ctx, block, content, null)
  return block
}

/** A number row "Left" and a sentence reading it twice over: the row, the number, the formula's body and its key. */
function sentence(ctx: Ctx) {
  const left = made(ctx, '620', 'zl')
  const body = `${link(left, 'Left')}*2`
  const said = made(ctx, `we have {=${body}} left`, 'zs')
  return { left, said, body, key: inlineCellKey(said, body) }
}

describe('a formula in a sentence', () => {
  beforeEach(() => {
    opened(INVOICES)
  })

  it('has a cell from the first read, worked out with the linked number’s cell in two statements, and none after', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, key } = sentence(ctx)
    step()
    expect(keeper.sizes().inlineCells).toBe(0)
    const rows = [row(said), row(left)]
    const first = counted(db, () => keeper.inlineFacts(ctx, rows))
    expect([...first.result]).toEqual([[said, { [key]: num(1240) }]])
    expect(first.runs).toBe(2)
    const again = counted(db, () => keeper.inlineFacts(ctx, rows))
    expect(again.result.get(said)).toEqual({ [key]: num(1240) })
    expect(again.runs).toBe(0)
    expect(keeper.sizes().inlineCells).toBe(1)
    expect(await fresh(said)).toEqual({ [key]: num(1240) })
  })

  it('follows the number it reads: the change set names its key', async () => {
    const { ctx, keeper, step, body } = await session()
    const { left, said, key } = sentence(ctx)
    step()
    facts(ctx, said)
    updateBlock(ctx, left, '700', null)
    const changed = body()
    const taken = counted(db, () => keeper.take(ctx, changed))
    expect(taken.result).toEqual([key])
    // The number's cell, read again.
    expect(taken.runs).toBe(1)
    expect(facts(ctx, said)).toEqual({ [key]: num(1400) })
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: num(1400) })
    expect(await fresh(said)).toEqual({ [key]: num(1400) })
  })

  it('runs no statement for a write naming nothing it reads, and one for a write to its row', async () => {
    const { ctx, keeper, step, body } = await session()
    const { said } = sentence(ctx)
    const other = made(ctx, 'Elsewhere', 'zq')
    step()
    facts(ctx, said)
    setBlockNote(ctx, other, 'A note')
    const elsewhere = body()
    const quiet = counted(db, () => keeper.take(ctx, elsewhere))
    expect(quiet.result).toEqual([])
    expect(quiet.runs).toBe(0)
    setBlockNote(ctx, said, 'A note')
    const here = body()
    expect(here.blocks).toContain(said)
    const own = counted(db, () => keeper.take(ctx, here))
    expect(own.result).toEqual([])
    expect(own.runs).toBe(1)
    expect(keeper.sizes().inlineCells).toBe(1)
  })

  it('lets its cell go when the text holds another body, and the new key answers', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, key } = sentence(ctx)
    step()
    facts(ctx, said)
    const before = keeper.sizes()
    expect(before.byValue).toBeGreaterThan(0)
    const body = `${link(left, 'Left')}*3`
    updateBlock(ctx, said, `we have {=${body}} left`, null)
    expect(step()).toEqual([])
    expect(keeper.sizes().inlineCells).toBe(0)
    expect(keeper.sizes().byValue).toBe(before.byValue - 1)
    const next = inlineCellKey(said, body)
    expect(next).not.toBe(key)
    expect(facts(ctx, said)).toEqual({ [next]: num(1860) })
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: { pending: true } })
  })

  it('shares one cell between two equal bodies in a row, and keeps a cell for each other', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, body, key } = sentence(ctx)
    const more = `${link(left, 'Left')}+1`
    updateBlock(ctx, said, `{=${body}} and {=${more}} and again {=${body}}`, null)
    step()
    expect(facts(ctx, said)).toEqual({ [key]: num(1240), [inlineCellKey(said, more)]: num(621) })
    expect(keeper.sizes().inlineCells).toBe(2)
    expect(await fresh(said)).toEqual(facts(ctx, said))
  })

  it('answers pending for a key asked before its text lands, and the row’s next change set names it', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, key } = sentence(ctx)
    step()
    const typed = `${link(left, 'Left')}-20`
    const waiting = inlineCellKey(said, typed)
    expect(keeper.valuesOf(ctx, [waiting, key])).toEqual({ [waiting]: { pending: true }, [key]: num(1240) })
    expect(keeper.sizes().inlineCells).toBe(1)
    updateBlock(ctx, said, `we have {=${typed}} left`, null)
    expect(step()).toEqual([waiting])
    expect(keeper.valuesOf(ctx, [waiting])).toEqual({ [waiting]: num(600) })
    expect(keeper.sizes().inlineCells).toBe(1)
  })

  it('reads the rows of several keys in one statement', async () => {
    const { ctx, keeper, step } = await session()
    const a = sentence(ctx)
    const b = made(ctx, `and {=${a.body}} here`, 'zt')
    step()
    const keys = [a.key, inlineCellKey(b, a.body)]
    const read = counted(db, () => keeper.valuesOf(ctx, keys))
    expect(read.result).toEqual({ [keys[0] ?? '']: num(1240), [keys[1] ?? '']: num(1240) })
    // The rows' texts, and the linked number's cell.
    expect(read.runs).toBe(2)
  })

  it('reads CHILDREN and ABOVE from its row, and from its new place once moved', async () => {
    const { ctx, step } = await session()
    const list = made(ctx, 'In all {=SUM(CHILDREN)}', 'zc')
    const one = made(ctx, '1', 'a', list)
    made(ctx, '2', 'b', list)
    const above = made(ctx, 'so far {=SUM(ABOVE)}', 'c', list)
    made(ctx, '4', 'd', list)
    step()
    const all = inlineCellKey(list, 'SUM(CHILDREN)')
    const sofar = inlineCellKey(above, 'SUM(ABOVE)')
    expect(facts(ctx, list)).toEqual({ [all]: num(7) })
    expect(facts(ctx, above)).toEqual({ [sofar]: num(3) })
    updateBlock(ctx, one, '10', null)
    expect(step().sort()).toEqual([all, sofar].sort())
    expect(facts(ctx, list)).toEqual({ [all]: num(16) })
    expect(facts(ctx, above)).toEqual({ [sofar]: num(12) })
    // Moved under Home, after Invoices' rows: it reads the rows above it there.
    const other = made(ctx, 'Others', 'zd')
    made(ctx, '100', 'a', other)
    movePlacement(ctx, db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(above, list) as string, other, 'b')
    expect(step()).toEqual(expect.arrayContaining([sofar]))
    expect(facts(ctx, above)).toEqual({ [sofar]: num(100) })
    expect(await fresh(above)).toEqual({ [sofar]: num(100) })
    expect(await fresh(list)).toEqual(facts(ctx, list))
  })

  it('shows a list in words, “… and 3 more”, and its key is named when the words change (FX6, D26)', async () => {
    const { ctx, keeper, step } = await session()
    const kit = made(ctx, 'Kit', 'zk')
    const said = made(ctx, 'Packed beside {=SIBLINGS}', 'a', kit)
    made(ctx, 'Brake pads', 'b', kit)
    made(ctx, 'Chain oil', 'c', kit)
    made(ctx, 'Tyre levers', 'd', kit)
    made(ctx, 'A pump', 'e', kit)
    const last = made(ctx, 'A bell', 'f', kit)
    step()
    const cells = keeper.sizes().cells
    const key = inlineCellKey(said, 'SIBLINGS')
    const words = (value: string): KeptFormula => ({ value: { kind: 'text', value } })
    expect(facts(ctx, said)).toEqual({ [key]: words('Brake pads, Chain oil and 3 more') })
    const snapshot = keeper.inlineSnapshotOf(ctx, [said]).get(said)
    expect(snapshot?.map((run) => run.formula)).toEqual([{ value: 'Brake pads, Chain oil and 3 more' }])
    // One more row: the count in the words rises, and the change set names the key.
    made(ctx, 'A lock', 'g', kit)
    expect(step()).toEqual([key])
    expect(facts(ctx, said)).toEqual({ [key]: words('Brake pads, Chain oil and 4 more') })
    // A row the words don't name is written again: the same words, and no key named.
    updateBlock(ctx, last, 'Two bells', null)
    expect(step()).toEqual([])
    expect(facts(ctx, said)).toEqual({ [key]: words('Brake pads, Chain oil and 4 more') })
    // The cell holds the words and no item.
    expect(keeper.sizes()).toMatchObject({ inlineCells: 1, cells })
    expect(await fresh(said)).toEqual(facts(ctx, said))
  })

  it('reads its row’s parent, and hears the row moved (#1576)', async () => {
    const { ctx, step } = await session()
    const first = made(ctx, '3', 'y1')
    const second = made(ctx, '40', 'y2')
    const said = made(ctx, 'one more is {=PARENT+1}', 'a', first)
    step()
    const key = inlineCellKey(said, 'PARENT+1')
    expect(facts(ctx, said)).toEqual({ [key]: num(4) })
    movePlacement(ctx, db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(said) as string, second, 'a')
    expect(step()).toContain(key)
    expect(facts(ctx, said)).toEqual({ [key]: num(41) })
    expect(await fresh(said)).toEqual({ [key]: num(41) })
  })

  it('reads its row’s properties as THIS', async () => {
    const { ctx, keeper, step } = await session()
    updateBlock(ctx, INV1, `Invoice 1 comes to {=${P}*${Q}}`, null)
    step()
    const key = inlineCellKey(INV1, `${P}*${Q}`)
    expect(facts(ctx, INV1)).toEqual({ [key]: num(36) })
    // Invoice 1's Qty, 3, typed again.
    updateBlock(ctx, id(31), '4', null)
    expect(step()).toContain(key)
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: num(48) })
    expect(await fresh(INV1)).toEqual({ [key]: num(48) })
  })

  it('in a value with no place of its own reads from the value’s first holder', async () => {
    const { ctx, keeper, step } = await session()
    made(ctx, '9', 'a', INV2)
    made(ctx, '5', 'a', LOOSE)
    const body = `${P}*2`
    const held = addPropertyValue(ctx, { id: fieldRowId(INV2, NOTE), blockId: INV2, propertyId: NOTE }, `twice {=${body}} of {=SUM(CHILDREN)}`, null)
    const value = held.refBlockId ?? ''
    step()
    expect(db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(value)).toBe(0)
    const key = inlineCellKey(value, body)
    const rows = inlineCellKey(value, 'SUM(CHILDREN)')
    // Invoice 2's Price is 10, and its one row holds 9.
    expect(facts(ctx, value)).toEqual({ [key]: num(20), [rows]: num(9) })
    updateBlock(ctx, id(32), '11', null)
    expect(step()).toContain(key)
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: num(22) })
    // Held by the loose node too, whose Price is 7 and whose row holds 5: the first holder stays THIS.
    addPropertyValue(ctx, { id: fieldRowId(LOOSE, NOTE), blockId: LOOSE, propertyId: NOTE }, '', value)
    step()
    expect(facts(ctx, value)).toEqual({ [key]: num(22), [rows]: num(9) })
    expect(await fresh(value)).toEqual(facts(ctx, value))
    // Taken off Invoice 2: the loose node is its first holder now, and the change set names both keys.
    removeValue(ctx, held.id, false)
    expect(step()).toEqual(expect.arrayContaining([key, rows]))
    expect(facts(ctx, value)).toEqual({ [key]: num(14), [rows]: num(5) })
    expect(await fresh(value)).toEqual(facts(ctx, value))
  })

  it('linking its own row reads the row’s text, and is no cycle', async () => {
    const { ctx, keeper, step } = await session()
    const said = made(ctx, 'About me', 'zm')
    step()
    // Written straight into the index, as a load writes a heading: `updateBlock`
    // turns a link to the row itself into its label (`canonicalizeContentLinks`).
    const body = `${link(said, 'me')}&"!"`
    const content = `About {=${body}}`
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(content, said)
    const key = inlineCellKey(said, body)
    const got = facts(ctx, said)?.[key]
    expect(got).toMatchObject({ value: { kind: 'text' } })
    // The row's text as a link to it yields it, and the mark after.
    const own = keeper.valuesOf(ctx, [said])[said]
    expect(own).toMatchObject({ value: { kind: 'text' } })
    expect(got).toEqual({ value: { kind: 'text', value: `${own !== undefined && 'value' in own && own.value.kind === 'text' ? own.value.value : ''}!` } })
    expect(await fresh(said)).toEqual({ [key]: got })
  })

  it('shows #REF! for a target in the Trash, and its value again once restored', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, key } = sentence(ctx)
    step()
    facts(ctx, said)
    trashBlock(ctx, left)
    expect(step()).toEqual([key])
    expect(keeper.valuesOf(ctx, [key])[key]).toMatchObject({ value: { kind: 'error', code: '#REF!' } })
    expect(await fresh(said)).toEqual(facts(ctx, said))
    restoreBlock(ctx, left)
    expect(step()).toEqual([key])
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: num(1240) })
  })

  it('says a node the index doesn’t hold isn’t shared, in a row of a shared node alone, and one in the Trash as ever', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said, key } = sentence(ctx)
    const body = `${link('019b5a10-0000-7000-8000-00000000fffe', 'private node')}*2`
    const other = made(ctx, `they have {=${body}} left`, 'zt')
    const otherKey = inlineCellKey(other, body)
    db.prepare('INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?), (?, ?)').run(said, HOME, other, HOME)
    trashBlock(ctx, left)
    step()
    expect(facts(ctx, other)).toEqual({ [otherKey]: { value: { kind: 'error', code: '#REF!', why: 'not-shared', node: HOME } } })
    expect(facts(ctx, said)).toEqual({ [key]: { value: { kind: 'error', code: '#REF!', why: 'trashed' } } })
    // Outside a shared node a link to a node gone reads as it did.
    db.prepare('DELETE FROM shared_blocks').run()
    expect(await fresh(other)).toEqual({ [otherKey]: { value: { kind: 'error', code: '#REF!', why: 'trashed' } } })
    expect(keeper.valuesOf(ctx, [key])[key]).toMatchObject({ value: { kind: 'error', why: 'trashed' } })
  })

  it('keeps its key and its cell through a rename of the node it links', async () => {
    const { ctx, keeper, step } = await session()
    const left = createBlock(ctx, '', null, HOME, 'zl').block.id
    setBlockKind(ctx, left, FORMULA_KIND)
    updateBlock(ctx, left, formula('Left =620'), null)
    const body = `${link(left, 'Left')}*2`
    const said = made(ctx, `we have {=${body}} left`, 'zs')
    step()
    const key = inlineCellKey(said, body)
    expect(facts(ctx, said)).toEqual({ [key]: num(1240) })
    relabelRenameOf(ctx, left, formula('Remaining =620'))
    step()
    expect(text(said)).toContain(link(left, 'Remaining'))
    expect(facts(ctx, said)).toEqual({ [key]: num(1240) })
    expect(keeper.sizes().inlineCells).toBe(1)
    // And through the next change of its value.
    updateBlock(ctx, left, formula('Remaining =700'), null)
    expect(step()).toContain(key)
    expect(facts(ctx, said)).toEqual({ [key]: num(1400) })
  })

  it('is dropped with every other by a rebuild, pending until the keeper opens, and made again by the next read', async () => {
    const { ctx, keeper, step, heard } = await session()
    const { said, key } = sentence(ctx)
    step()
    facts(ctx, said)
    heard.length = 0
    keeper.rebuild(() => ctx)
    expect(keeper.sizes().inlineCells).toBe(0)
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: { pending: true } })
    expect(keeper.inlineFacts(ctx, [row(said)]).size).toBe(0)
    await keeper.settled()
    // Answered pending while the rebuild was out, it is named at its end (#1638).
    expect(heard.flat()).toContain(key)
    expect(heard).not.toContain('all')
    expect(keeper.sizes().inlineCells).toBe(0)
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: num(1240) })
    expect(keeper.sizes().inlineCells).toBe(1)
  })

  it('is none in a formula row and in a code block', async () => {
    const { ctx, keeper, step } = await session()
    const { said, key } = sentence(ctx)
    const code = made(ctx, 'let a = {=1+2}', 'zk')
    setBlockKind(ctx, code, CODE_KIND)
    step()
    expect(keeper.inlineFacts(ctx, [{ ...row(code), content: '' }]).size).toBe(0)
    expect(keeper.valuesOf(ctx, [inlineCellKey(code, '1+2')])).toEqual({ [inlineCellKey(code, '1+2')]: { pending: true } })
    facts(ctx, said)
    expect(keeper.sizes().inlineCells).toBe(1)
    // The sentence made a formula row: its braces are its own (2.7), and its cell goes.
    setBlockKind(ctx, said, FORMULA_KIND)
    step()
    expect(keeper.sizes().inlineCells).toBe(0)
    expect(keeper.valuesOf(ctx, [key])).toEqual({ [key]: { pending: true } })
  })

  it('has a key no id and no property’s cell shares', async () => {
    const { ctx, keeper } = await session()
    const { said, key } = sentence(ctx)
    // The row's own value, a property's cell and the sentence's formula, asked together.
    const total = formulaCellKey(INV1, id(3))
    const got = keeper.valuesOf(ctx, [said, total, key])
    expect(got[key]).toEqual(num(1240))
    expect(got[total]).toEqual(num(36))
    expect(got[said]).toMatchObject({ value: { kind: 'text' } })
  })
})

describe('the result an open formula in a sentence shows', () => {
  beforeEach(() => {
    opened(INVOICES)
  })

  it('is a preview as its row, and a formula reading the row is no cycle for it', async () => {
    const { ctx, keeper, step } = await session()
    const { left, said } = sentence(ctx)
    const reader = createBlock(ctx, '', null, HOME, 'zr').block.id
    setBlockKind(ctx, reader, FORMULA_KIND)
    updateBlock(ctx, reader, formula(`=${link(said, 'we have')}&"!"`), null)
    step()
    const before = keeper.sizes()
    expect(await keeper.preview(ctx, said, `${link(left, 'Left')}+${QTY.length}`, true)).toEqual(num(620 + QTY.length))
    const read = keeper.fact(reader)
    expect(read).toMatchObject({ value: { kind: 'text' } })
    const shown = read !== undefined && 'value' in read && read.value.kind === 'text' ? read.value.value : ''
    expect(await keeper.preview(ctx, said, `${link(reader, 'Said')}&"?"`, true)).toEqual({ value: { kind: 'text', value: `${shown}?` } })
    // A formula row's own preview keeps its rule: a formula reading it, read by it, is a cycle.
    expect(await keeper.preview(ctx, said, `${link(reader, 'Said')}&"?"`)).toMatchObject({ value: { kind: 'error', code: '#REF!' } })
    expect(keeper.sizes()).toEqual(before)
  })
})

describe('the result an open formula shows over a tag no formula reads yet (backlog #1567)', () => {
  /** The invoices with no formula reading #invoice or #bill: the keeper keeps neither tag's list. */
  const unread = INVOICES.split(/(?=^\*+ )/mu)
    .filter((heading) => !heading.includes(`:ID: ${TAGSUM}\n`) && !heading.includes(`:ID: ${COUNTED}\n`))
    .join('')

  beforeEach(() => {
    opened(unread)
  })

  it('sums the tag’s nodes as the closed formula does, keeping nothing', async () => {
    const { ctx, keeper, step } = await session()
    expect(keeper.keptList(INVOICE)).toBeUndefined()
    const before = keeper.sizes()
    const body = `SUM(${link(INVOICE, 'invoice')}[${link(TOTAL, 'Total')}])`
    const said = made(ctx, 'the invoices total so far', 'zs')
    step()
    // Invoice 1's Total, 12 × 3; Invoice 2 has no Qty. The tag's own block holds one row, its Fields.
    const open = await keeper.preview(ctx, said, body, true)
    expect(open).toEqual(num(36))
    expect(await keeper.preview(ctx, said, `COUNT(${link(BILL, 'bill')})+COUNTA(${link(INVOICE, 'invoice')})`, true)).toEqual(num(2))
    expect(keeper.sizes()).toEqual(before)
    updateBlock(ctx, said, `the invoices total {=${body}} so far`, null)
    step()
    facts(ctx, said)
    await keeper.settled()
    expect(facts(ctx, said)).toEqual({ [inlineCellKey(said, body)]: open })
  })
})

describe('the sentences’ cells over the writer’s walk', () => {
  beforeEach(() => {
    opened(SOURCE)
  })

  /** The live rows whose text holds a formula, as a window lists them. */
  const sentences = () =>
    db
      .prepare(
        `SELECT id, content FROM blocks WHERE instr(content, '{=') > 0 AND (kind IS NULL OR kind NOT IN ('${FORMULA_KIND}', '${CODE_KIND}')) ` +
          'AND id NOT IN (SELECT block_id FROM trash) ORDER BY rowid',
      )
      .all() as Array<{ id: string; content: string }>

  /** Each sentence's values as `keeper` holds them once what the read sent out has landed. */
  async function shown(ctx: Ctx, keeper: FormulaKeeper): Promise<Record<string, Record<string, KeptFormula>>> {
    const rows = sentences()
    keeper.inlineFacts(ctx, rows)
    await keeper.settled()
    return Object.fromEntries(keeper.inlineFacts(ctx, rows))
  }

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)
  for (const { seed, late } of [
    { seed: 0xf5a1, late: false },
    { seed: 0xf5a2, late: true },
  ]) {
    it(`equal a keeper built from scratch after every write of a ${String(STEPS)}-step walk (seed ${seed.toString(16)}${late ? ', lists past the keeper’s lengths, read late' : ''})`, async () => {
      const trashHeld = new TrashHeldWatch(db)
      trashHeld.install()
      const changes = new ChangeSets(db)
      changes.install()
      const searches = new SearchKeeper()
      const searchRows = async (c: Ctx, node: string) => (getSearchQuery(c, node) === null ? null : await searchResultIds(c, node))
      const keeper = new FormulaKeeper({
        searchRows,
        ...(late
          ? {
              limits: { whole: 3, moved: 4, thread: 6 },
              wholeRows: async (parent, mark) => {
                const columns = readListColumns(db, parent, mark)
                await new Promise((resolve) => setImmediate(resolve))
                return { columns }
              },
            }
          : {}),
      })
      const ctx: Ctx = {
        db,
        requestOrgSync: () => {
          trashHeld.settle()
        },
        searches,
        formulas: keeper,
      }
      const step = (): string[] => {
        const body = changes.drain()
        if (body === null) return []
        const named = searches.take(ctx, body)
        return keeper.take(ctx, { ...body, results: [...named.now, ...named.later] })
      }
      const random = seeded(seed)
      const { ops, at, pick, live } = walkOps(ctx, random, { calendar: false })
      const any = () => pick(live())
      const say = (text: string) => updateBlock(ctx, any(), text, null)
      ops.push(
        // Sentences reading a link, their own rows, the rows above them, a search node's results and the clock.
        () => say(`Step ${String(at.n)} holds {=[[id:${any()}][a]]+1} of them`),
        () => say(`Step ${String(at.n)}: {=SUM(CHILDREN)} below and {=SUM(ABOVE)} above`),
        () => say(`{=[[id:${any()}][a]]*2} and {=[[id:${any()}][b]]*2} at step ${String(at.n)}`),
        () => say(`{=COUNT([[id:${SEARCH}][Open tasks]])} open, {=SUM([[id:${pick([WALK_HOME, ...live()])}][x]])} in all`),
        () => say(`Since {=IF(TODAY()>0;SUM(ABOVE);0)}`),
        // Number rows, written and made, and a formula row for the sentences to read.
        () => updateBlock(ctx, any(), String(Math.floor(random() * 100) / 4), null),
        () => createBlock(ctx, String(at.n % 17), null, pick([WALK_HOME, ...live()]), `f${String(at.n).padStart(5, '0')}`),
        () => {
          const row = any()
          setBlockKind(ctx, row, FORMULA_KIND)
          updateBlock(ctx, row, storedFormula(`Sum ${String(at.n)} =SUM(CHILDREN)+[[id:${any()}][a]]`), null)
        },
      )
      const plain: Ctx = { db, requestOrgSync: () => {} }
      const fresh = async () => {
        const made = new FormulaKeeper({
          searchRows: async (c, node) => {
            const query = getSearchQuery(c, node)
            return query === null ? null : (await executeSearchQuery(plain, node, query)).map((r) => r.block.id)
          },
        })
        const own: Ctx = { ...plain, formulas: made }
        made.open(own)
        await made.settled()
        return shown(own, made)
      }
      keeper.open(ctx)
      await keeper.settled()
      let named = 0
      let numbers = 0
      let most = 0
      for (at.n = 0; at.n < STEPS; at.n++) {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
        if (step().some((key) => key.includes('='))) named++
        await keeper.settled()
        const now = await shown(ctx, keeper)
        expect(now, `step ${String(at.n)}`).toEqual(await fresh())
        if (Object.values(now).some((row) => Object.values(row).some((v) => 'value' in v && v.value.kind === 'number'))) numbers++
        most = Math.max(most, Object.keys(now).length)
        if (at.n % 10 === 9) await letGo()
      }
      // The walk wrote sentences, its change sets named their keys (9 of 150 steps and 58 of 800 when
      // written), and most steps held one whose value is a number.
      expect(most).toBeGreaterThan(3)
      expect(named).toBeGreaterThan(STEPS / 40)
      expect(numbers).toBeGreaterThan(STEPS / 2)
    }, 240_000)
  }
})
