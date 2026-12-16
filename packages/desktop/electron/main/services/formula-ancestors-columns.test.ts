// A property's formula reading the nodes above each node (#1576, step 3,
// docs/plans/formula-ancestors.md): a computed column reads the chains of a
// batch of rows in one statement beside their slots, so a column reading
// PARENT costs as many statements for 60 rows as for 20, and its values are
// those each node's own formula would give. A node moved under another parent
// changes its row's value.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { INV1, INV2, INVOICES, LIST, LOOSE, PRICE, TAGSUM, TOTAL_FORMULA, formula, link } from '../../../test-support/invoice-workspace.js'
import { countedAsync } from '../../../test-support/counted.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addPropertyValue } from './block-properties.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import { readAncestorsOf } from './formula-world.js'
import { movePlacement } from './placement-edits.js'
import { searchResultIds } from './search.js'
import { getSearchQuery } from './search-queries.js'
import { SearchKeeper } from './search-kept.js'
import { addTag } from './tag-edits.js'
import { fieldRowId } from './tag-fields.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-ancestors-columns-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
  ctx = { db, requestOrgSync: () => {} }
  // Invoices holds a Price of its own, 100; Loose's is 7.
  addPropertyValue(ctx, { id: fieldRowId(LIST, PRICE), blockId: LIST, propertyId: PRICE }, '100', null)
  updateBlock(ctx, TOTAL_FORMULA, formula(`=PARENT[@${link(PRICE, 'Price')}]+1`), null)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A keeper opened on the index as it stands, its values worked out. */
async function opened(): Promise<FormulaKeeper> {
  const keeper = new FormulaKeeper({ searchRows: async (c, node) => (getSearchQuery(c, node) === null ? null : await searchResultIds(c, node)) })
  keeper.open({ db, requestOrgSync: () => {}, searches: new SearchKeeper(), formulas: keeper })
  await keeper.settled()
  return keeper
}

/** `n` more invoices under Invoices, each tagged. */
function moreInvoices(n: number, from = 0): void {
  for (let i = from; i < from + n; i++) {
    const made = createBlock(ctx, `Invoice ${String(i + 3)}`, null, LIST, `z${String(i).padStart(5, '0')}`).block.id
    addTag(ctx, made, 'invoice')
  }
}

describe('a property’s formula reading PARENT', () => {
  it('gives each node its parent’s value, and a node moved its new parent’s', async () => {
    // SUM(#invoice[Total]): Invoice 1 and Invoice 2 under Invoices, 101 each.
    expect((await opened()).fact(TAGSUM)).toEqual({ value: { kind: 'number', value: 202 } })
    const placement = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(INV2, LIST) as string
    movePlacement(ctx, placement, LOOSE, 'b')
    expect((await opened()).fact(TAGSUM)).toEqual({ value: { kind: 'number', value: 101 + 8 } })
  })

  it('reads a batch’s chains in one statement, as many for 60 rows as for 20', async () => {
    moreInvoices(18)
    const small = await countedAsync(db, opened)
    expect(small.result.fact(TAGSUM)).toEqual({ value: { kind: 'number', value: 20 * 101 } })
    moreInvoices(40, 18)
    const large = await countedAsync(db, opened)
    expect(large.result.fact(TAGSUM)).toEqual({ value: { kind: 'number', value: 60 * 101 } })
    const chains = (sources: readonly string[]) => sources.filter((sql) => sql.includes('json_each(@nodes)')).length
    // One for each column read, Invoices' and #invoice's, and one for Invoice 1's Total read alone: none a row.
    expect(chains(small.sources)).toBe(3)
    expect(chains(large.sources)).toBe(3)
    expect(large.runs).toBe(small.runs)
  })

  it('reads one chain for each node of a batch, as each node’s own read gives it', () => {
    const reads = readAncestorsOf(db, [INV1, INV2, INV1], { levels: 1 })
    expect([...reads.keys()].sort()).toEqual([INV1, INV2].sort())
    expect(reads.get(INV1)?.found).toEqual({ node: LIST })
    expect(reads.get(INV2)?.placed).toEqual([INV2])
  })
})
