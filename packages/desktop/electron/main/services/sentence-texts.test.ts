// The nodes a window names by a label holding a formula in a sentence
// (backlog #1641, `sentence-texts.ts`): each one's text and its formulas'
// values, for every node asked in one statement and one call to the keeper; a
// plain row, a formula row, a code block and a node gone left out; the values
// those of the row's own list read.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { CODE_KIND, inlineCellKey, type KeptFormula } from '@aleph/shared'
import { HOME, INVOICES, link } from '../../../test-support/invoice-workspace.js'
import { counted } from '../../../test-support/counted.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import { SearchKeeper } from './search-kept.js'
import { setBlockKind } from './search.js'
import { readSentences } from './sentence-texts.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-sentence-texts-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

async function keeperCtx(): Promise<{ ctx: Ctx; keeper: FormulaKeeper }> {
  const keeper = new FormulaKeeper()
  const ctx: Ctx = { db, requestOrgSync: () => {}, searches: new SearchKeeper(), formulas: keeper }
  keeper.open(ctx)
  await keeper.settled()
  return { ctx, keeper }
}

/** A row under Home holding `content`, written as typing writes it. */
function made(ctx: Ctx, content: string, at: string): string {
  const block = createBlock(ctx, '', null, HOME, at).block.id
  updateBlock(ctx, block, content, null)
  return block
}

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })

describe('the nodes a label names, read with their formulas’ values', () => {
  it('gives each sentence’s text and values in one statement, and leaves out the rest', async () => {
    const { ctx, keeper } = await keeperCtx()
    const left = made(ctx, '620', 'zl')
    const body = `${link(left, 'Left')}*2`
    const said = made(ctx, `we have {=${body}} left`, 'zs')
    const plain = made(ctx, 'a plain line', 'zp')
    const code = made(ctx, 'x = {=1}', 'zc')
    setBlockKind(ctx, code, CODE_KIND)
    const key = inlineCellKey(said, body)
    // The keeper works the cell out at its first read; its second read holds the value.
    readSentences(ctx, [said])
    await keeper.settled()
    const read = counted(db, () => readSentences(ctx, [said, plain, code, 'gone', said]))
    expect(read.result).toEqual({ [said]: { text: `we have {=${body}} left`, values: { [key]: num(1240) } } })
    expect(read.runs).toBe(1)
  })

  it('reads nothing for no node, and gives texts with no values where no keeper runs', () => {
    const ctx: Ctx = { db, requestOrgSync: () => {}, searches: new SearchKeeper() }
    const said = made(ctx, 'the share {=1/0} of 30', 'zs')
    expect(counted(db, () => readSentences(ctx, [])).runs).toBe(0)
    expect(readSentences(ctx, [said])).toEqual({ [said]: { text: 'the share {=1/0} of 30', values: {} } })
  })
})
