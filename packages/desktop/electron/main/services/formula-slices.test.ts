// A long column is worked out in slices that end by 8 ms (backlog #1710):
// each stops before the batch of rows that would take it past, where it once
// ran one batch over. The time here is the test's own, a set cost for each
// row worked out, so what is held is when a slice stops and not how fast the
// machine is; `formula-perf-lists.test.ts` reads the real times on the Mac.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_BUILT_IN_FIELDS, present } from '@aleph/shared'
import { INVOICE, INVOICES, LIST, TOTAL } from '../../../test-support/invoice-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import { SLICE_MS, Slice } from './formula-slices.js'
import { addTag } from './tag-edits.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-slices-'))
  db = openDatabase(dir)
  loadWorkspace(db, INVOICES)
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** What a batch of 64 rows takes, ms: 3 end at 6.6, a fourth at 8.8. */
const BATCH_MS = 2.2
const ROWS = 640

describe('a column longer than one slice', () => {
  for (const [what, def] of [
    ['a property set by a formula', TOTAL],
    ['the day each node sits in', FORMULA_BUILT_IN_FIELDS.day],
  ] as const) {
    it(`stops each slice before the batch that would take it past ${String(SLICE_MS)} ms: ${what}`, async () => {
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      for (let i = 0; i < ROWS; i++) addTag(ctx, createBlock(ctx, `Invoice ${String(i)}`, null, LIST, `x${String(i).padStart(4, '0')}`).block.id, 'invoice')
      const keeper = new FormulaKeeper({ limits: { thread: 100 } })
      keeper.open(ctx)
      await keeper.settled()
      const list = present(keeper.keptList(INVOICE))
      const ask = () => (def === TOTAL ? keeper.columnAcross(ctx, INVOICE, TOTAL) : keeper.builtIn(ctx, list, def))
      ask()
      await keeper.settled()
      const column = present(list.columns.get(def))
      column.allStale()

      // The clock stands but for the rows worked out.
      vi.spyOn(performance, 'now').mockImplementation(() => ((column.length - column.stale) / 64) * BATCH_MS)
      const slices: number[] = []
      const plain = globalThis.setImmediate
      vi.spyOn(globalThis, 'setImmediate').mockImplementation((slice: () => void) =>
        plain(() => {
          const from = performance.now()
          slice()
          slices.push(performance.now() - from)
        }),
      )
      ask()
      await keeper.settled()
      expect(column.stale).toBe(0)
      expect(slices.length).toBeGreaterThan(2)
      expect(Math.max(...slices)).toBeCloseTo(3 * BATCH_MS, 5)
      expect(Math.max(...slices)).toBeLessThanOrEqual(SLICE_MS)
    })
  }
})

describe('a slice', () => {
  /** How many batches of the lengths given a slice runs, the last length for every one after. */
  const batches = (...lengths: number[]) => {
    let now = 100
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const slice = new Slice()
    let ran = 0
    while (ran < 50 && slice.fits()) now += present(lengths[Math.min(ran++, lengths.length - 1)])
    return ran
  }

  it('runs one batch however long, and stops once its longest so far would not fit', () => {
    expect(batches(20)).toBe(1)
    expect(batches(4)).toBe(2)
    expect(batches(5)).toBe(1)
    // A slow batch among quick ones: a second as slow would end at 8.5.
    expect(batches(0.5, 4, 0.5)).toBe(2)
    expect(batches(1)).toBe(8)
  })
})
