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
})
