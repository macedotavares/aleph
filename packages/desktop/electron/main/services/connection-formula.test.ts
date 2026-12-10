// A formula node as a connection reads it, and the Kind choice that finds it
// (FX2 step 11, docs/plans/fx2-formula-rows.md 2.11): `read_node` gives a
// formula's value next to its text, in the marks Aleph shows it in; the
// guide says what a formula is; a search for the Formula kind lists formula
// nodes and no other.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FILE_FORMULA_OPTIONS, FORMULA_KIND, formulaStoredText } from '@aleph/shared'
import { DETAIL, PROJECT, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { updateBlock } from './block-edits.js'
import { GUIDE, runTool } from './connection-tools.js'
import { FormulaKeeper } from './formula-kept.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { formula, INV1, INV2, INVOICES, NOTE1, P, Q, TOTAL, TOTAL_FORMULA } from '../../../test-support/invoice-workspace.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-formula-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const makeFormula = (id: string, typed: string) => {
  setBlockKind({ db, requestOrgSync: () => {} }, id, FORMULA_KIND)
  updateBlock({ db, requestOrgSync: () => {} }, id, formulaStoredText(typed, FILE_FORMULA_OPTIONS), null)
}

interface Page {
  text: string
  value?: string
  error?: { token: string; words: string }
  calculating?: true
  rows: Array<{ id: string; text: string; value?: string }>
}

describe('read_node on a formula', () => {
  it('gives its value next to its text, on the page and among the rows', async () => {
    makeFormula(STEP, 'Rent =800*12')
    makeFormula(DETAIL, '=1/0')
    const keeper = new FormulaKeeper()
    const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
    keeper.open(ctx)
    await keeper.settled()
    const read = async (id: string) => JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id })).text) as Page
    const page = await read(STEP)
    expect(page.text).toContain('Rent')
    expect(page.value).toBe('9 600')
    expect(page.error).toBeUndefined()
    const failed = await read(DETAIL)
    expect(failed.value).toBeUndefined()
    expect(failed.error?.token).toBe('#DIV/0!')
    expect(failed.error?.words).not.toBe('')
    const parent = await read(PROJECT)
    expect(parent.rows.find((r) => r.id === STEP)?.value).toBe('9 600')
  })

  it('says a value is still being worked out, and gives none for a node that is no formula', async () => {
    makeFormula(STEP, 'Rent =800')
    const keeper = new FormulaKeeper()
    const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
    keeper.open(ctx)
    const pending = JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: STEP })).text) as Page
    expect(pending.calculating).toBe(true)
    expect(pending.value).toBeUndefined()
    await keeper.settled()
    const plain = JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: PROJECT })).text) as Page
    expect(plain.value).toBeUndefined()
    expect(plain.calculating).toBeUndefined()
    expect(plain.error).toBeUndefined()
  })

  it('answers with no value when no keeper is open', async () => {
    makeFormula(STEP, 'Rent =800')
    const page = JSON.parse((await runTool({ db, requestOrgSync: () => {} }, 'Claude', 'read_node', { id: STEP })).text) as Page
    expect(page.value).toBeUndefined()
  })
})

describe('the Formula kind', () => {
  it('lists formula nodes and no other, and its Not lists the rest', async () => {
    makeFormula(STEP, 'Rent =800')
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const found = await executeSearchQuery(ctx, PROJECT, { filter: { kind: 'block-kind', is: 'formula' } })
    expect(found.map((b) => b.block.id)).toEqual([STEP])
    const rest = await executeSearchQuery(ctx, PROJECT, { filter: { kind: 'not', child: { kind: 'block-kind', is: 'formula' } } })
    expect(rest.map((b) => b.block.id)).not.toContain(STEP)
    expect(rest.length).toBeGreaterThan(0)
  })

  it('is a condition an app can write', async () => {
    makeFormula(STEP, 'Rent =800')
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const made = JSON.parse(
      (await runTool(ctx, 'Claude', 'add_search_node', { parent: PROJECT, title: 'Formulas', query: { kind: 'block-kind', is: 'formula' } })).text,
    ) as { id: string; rows: Array<{ id: string }> }
    expect(made.rows.map((r) => r.id)).toEqual([STEP])
  })
})

describe('the guide', () => {
  it('says what a formula is and that the file holds the formula alone', () => {
    expect(GUIDE).toContain(
      'A formula is a node whose text starts with =, as in Total =SUM(ABOVE). read_node gives its value; the file holds the formula alone.',
    )
  })

  it('says a property set by a formula is read and never written (FX4)', () => {
    expect(GUIDE).toContain(
      'A property set by a formula works out its value for each node that has it. read_node shows the value; set_property and clear_property can’t write it.',
    )
  })
})

// Formulas in properties as an app reads them (FX4 2.16), over the invented
// invoices: Total set by `[@Price]*[@Qty]`, Invoice 1's Note `=[@Price]*2`.
describe('a property set by a formula, and a formula value, through the connection', () => {
  let invoices: Database
  let invoicesDir: string
  beforeEach(() => {
    invoicesDir = mkdtempSync(join(tmpdir(), 'aleph-connection-fields-'))
    invoices = openDatabase(invoicesDir)
    loadWorkspace(invoices, INVOICES)
  })
  afterEach(() => {
    invoices.close()
    rmSync(invoicesDir, { recursive: true, force: true })
  })

  const opened = async (): Promise<Ctx> => {
    const keeper = new FormulaKeeper()
    const ctx: Ctx = { db: invoices, requestOrgSync: () => {}, formulas: keeper }
    keeper.open(ctx)
    await keeper.settled()
    return ctx
  }
  const propertiesOf = async (ctx: Ctx, id: string) =>
    (JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id })).text) as { properties: Record<string, unknown[]> }).properties

  it('read_node gives the value worked out for the node and a formula value’s result, as Aleph shows them', async () => {
    const ctx = await opened()
    const first = await propertiesOf(ctx, INV1)
    expect(first['Total']).toEqual(['36'])
    expect(first['Note']).toEqual(['24'])
    expect(first['Price']).toEqual(['12'])
    // No Qty: 10 times empty is 0.
    expect((await propertiesOf(ctx, INV2))['Total']).toEqual(['0'])
  })

  it('read_node gives an error’s token and words, and says a value is being worked out', async () => {
    updateBlock({ db: invoices, requestOrgSync: () => {} }, TOTAL_FORMULA, formula(`=[@[[id:${TOTAL}][Total]]]+1`), null)
    updateBlock({ db: invoices, requestOrgSync: () => {} }, NOTE1, formula('=1/0'), null)
    const keeper = new FormulaKeeper()
    const pending: Ctx = { db: invoices, requestOrgSync: () => {}, formulas: keeper }
    expect((await propertiesOf(pending, INV1))['Total']).toEqual([{ calculating: true }])
    keeper.open(pending)
    await keeper.settled()
    const read = await propertiesOf(pending, INV1)
    expect(read['Total']).toEqual([{ error: { token: '#REF!', words: expect.any(String) as string } }])
    expect(read['Note']).toEqual([{ error: { token: '#DIV/0!', words: 'This formula divides by zero.' } }])
  })

  it('tags_and_properties names a property’s formula in the workspace’s marks', async () => {
    const ctx = await opened()
    const read = JSON.parse((await runTool(ctx, 'Claude', 'tags_and_properties', {})).text) as { properties: Array<{ name: string; formula?: string }> }
    expect(read.properties.find((p) => p.name === 'Total')?.formula).toBe(`=${P}*${Q}`)
    expect(read.properties.find((p) => p.name === 'Price')?.formula).toBeUndefined()
  })

  it('set_property and clear_property refuse a property set by a formula, with words, and write nothing', async () => {
    const ctx = await opened()
    const before = invoices.prepare('SELECT COUNT(*) FROM block_property_values').pluck().get()
    const refusal = 'Total is set by a formula, so it can’t be written. The person changes its formula in Aleph.'
    await expect(runTool(ctx, 'Claude', 'set_property', { id: INV1, property: 'Total', value: 5 })).rejects.toThrow(refusal)
    await expect(runTool(ctx, 'Claude', 'clear_property', { id: INV1, property: 'total' })).rejects.toThrow(refusal)
    expect(invoices.prepare('SELECT COUNT(*) FROM block_property_values').pluck().get()).toBe(before)
    // A stored property it reads is written as any other.
    await runTool(ctx, 'Claude', 'set_property', { id: INV1, property: 'Qty', value: 4 })
    expect(invoices.prepare('SELECT COUNT(*) FROM block_property_values').pluck().get()).toBe(before)
  })
})
