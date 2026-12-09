// The formulas' keeper against the targets of FX2's 2.4
// (docs/plans/fx2-formula-rows.md, `formula-kept.ts`), in a workspace of
// 100,000 blocks and in one of 1,000,000, each holding a list of 1,000 number
// rows and one list of the rest, with a SUM over each:
//
// - a write that names nothing a formula reads runs no statement, under 0.1 ms;
// - a digit typed in a number the SUM over 1,000 rows reads: 3 statements or
//   fewer, 2 ms or less;
// - the same in the long list: 16 ms or less at 100,000 rows, 150 ms or less
//   at 1,000,000;
// - the first build holds the main process no longer than 16 ms at a time but
//   for the long SUM's own evaluation, the long list read off it;
// - the keeper's heap, 64 bytes a row read or less, 100 MB or less;
// - the same formulas run as many statements at both sizes.
//
// On demand, with the perf suite: ALEPH_PERF=1 (pnpm test:perf formula-perf),
// on the Mac, never while EA15's measuring lock is held. `ALEPH_PERF_FORMULA_SIZES`
// sets the sizes, by default 100000,1000000; the larger takes about a minute to grow.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND } from '@aleph/shared'
import { HOME, PROJECT, SOURCE, storedFormula } from '../../../test-support/writer-workspace.js'
import { counted } from '../../../test-support/counted.js'
import { letGo } from '../../../test-support/let-go.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, setBlockNote, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import type { ListColumns } from './formula-columns.js'
import { readListColumns } from './formula-world.js'
import { setBlockKind } from './search.js'

const SIZES = (process.env['ALEPH_PERF_FORMULA_SIZES'] ?? '100000,1000000').split(',').map(Number)
const SHORT = 1_000

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-formula-perf-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** `n` number rows under `parent`, each `prefix`'s, written straight into the index in one statement each table. */
function grow(parent: string, prefix: string, n: number): void {
  const rows = `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(n - 1)})`
  db.transaction(() => {
    db.exec(
      `${rows} INSERT INTO blocks (id, content, created_at, updated_at) SELECT printf('${prefix}000000-0000-4000-a000-%012d', i), CAST(i % 97 AS TEXT), 0, 0 FROM n`,
    )
    db.exec(
      `${rows} INSERT INTO placements (id, block_id, parent_id, position, created_at) ` +
        `SELECT printf('${prefix}100000-0000-4000-a000-%012d', i), printf('${prefix}000000-0000-4000-a000-%012d', i), '${parent}', printf('a%08d', i), 0 FROM n`,
    )
  })()
}

const rowId = (prefix: string, i: number) => `${prefix}000000-0000-4000-a000-${String(i).padStart(12, '0')}`

/** The heap and the buffers outside it, collected first. */
async function memory(): Promise<number> {
  await letGo()
  const { heapUsed, arrayBuffers } = process.memoryUsage()
  return heapUsed + arrayBuffers
}

interface Measured {
  quiet: { runs: number; ms: number }
  short: { runs: number; ms: number }
  long: { runs: number; ms: number }
  open: { runs: number; longest: number }
  bytesPerRow: number
  heapMb: number
}

/** The workspace grown to `blocks`, its two SUMs kept, and each target measured. */
async function measure(blocks: number): Promise<Measured> {
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  const short = createBlock(ctx, 'Short', null, HOME, 'zx').block.id
  const long = createBlock(ctx, 'Long', null, HOME, 'zy').block.id
  const longRows = blocks - SHORT
  grow(short, 'b1', SHORT)
  grow(long, 'b2', longRows)
  for (const [at, list] of [short, long].entries()) {
    const sum = createBlock(ctx, '', null, HOME, `zz${String(at)}`).block.id
    setBlockKind(ctx, sum, FORMULA_KIND)
    updateBlock(ctx, sum, storedFormula(`=SUM([[id:${list}][List]])`), null)
  }
  const changes = new ChangeSets(db)
  changes.install()
  const before = await memory()
  // The long list read whole on a thread: read here before the open, so the main side's work is the keeper's alone.
  let read: ListColumns | null = null
  const keeper = new FormulaKeeper({
    wholeRows: async () => {
      await new Promise((resolve) => setImmediate(resolve))
      const columns = read
      read = null
      return { columns }
    },
  })
  const kept: Ctx = { ...ctx, formulas: keeper }
  read = readListColumns(db, long, '.')
  const delay = monitorEventLoopDelay({ resolution: 1 })
  delay.enable()
  const opened = counted(db, () => {
    keeper.open(kept)
  })
  await keeper.settled()
  delay.disable()
  const heap = (await memory()) - before
  const take = (write: () => void) => {
    write()
    const body = changes.drain() ?? { blocks: [], places: [], lists: [] }
    const t0 = performance.now()
    const taken = counted(db, () => keeper.take(kept, { ...body, results: [] }))
    return { runs: taken.runs, ms: performance.now() - t0 }
  }
  /** The best of five, warm. */
  const best = (write: (n: number) => void) => {
    const runs = [0, 1, 2, 3, 4].map((n) =>
      take(() => {
        write(n)
      }),
    )
    return { runs: Math.max(...runs.map((r) => r.runs)), ms: Math.min(...runs.map((r) => r.ms)) }
  }
  const measured: Measured = {
    quiet: best((n) => setBlockNote(ctx, PROJECT, `A note ${String(n)}`)),
    short: best((n) => updateBlock(ctx, rowId('b1', SHORT / 2), String(13 + n), null)),
    long: best((n) => updateBlock(ctx, rowId('b2', Math.floor(longRows / 2)), String(13 + n), null)),
    open: { runs: opened.runs, longest: delay.max / 1e6 },
    bytesPerRow: heap / blocks,
    heapMb: heap / 1024 / 1024,
  }
  changes.uninstall()
  return measured
}

describe.skipIf(!process.env['ALEPH_PERF'])('the formulas’ keeper meets its targets (pnpm test:perf formula-perf)', () => {
  const results = new Map<number, Measured>()
  for (const blocks of SIZES) {
    it(`at ${blocks.toLocaleString('en')} blocks`, async () => {
      const m = await measure(blocks)
      results.set(blocks, m)
      const line = (what: string, value: string, target: string) => {
        // Straight to the terminal: the run's console is shown only for a test that fails.
        process.stdout.write(`${blocks.toLocaleString('en')} blocks, ${what}: ${value} (target ${target})\n`)
      }
      line('a write naming nothing a formula reads', `${String(m.quiet.runs)} statements, ${m.quiet.ms.toFixed(3)} ms`, '0, 0.1 ms')
      line(`a digit in a SUM over ${SHORT.toLocaleString('en')} rows`, `${String(m.short.runs)} statements, ${m.short.ms.toFixed(2)} ms`, '3, 2 ms')
      const longTarget = blocks >= 1_000_000 ? 150 : 16
      line(
        `a digit in a SUM over ${(blocks - SHORT).toLocaleString('en')} rows`,
        `${String(m.long.runs)} statements, ${m.long.ms.toFixed(1)} ms`,
        `${String(longTarget)} ms`,
      )
      line(
        'the first build, its longest hold of the main process',
        `${m.open.longest.toFixed(1)} ms`,
        `16 ms but the long SUM's evaluation, ${m.long.ms.toFixed(1)} ms`,
      )
      line('the keeper’s heap', `${m.bytesPerRow.toFixed(0)} bytes a row, ${m.heapMb.toFixed(1)} MB`, '64 bytes, 100 MB')
      expect(m.quiet.runs).toBe(0)
      expect(m.quiet.ms).toBeLessThan(0.1)
      expect(m.short.runs).toBeLessThanOrEqual(3)
      expect(m.short.ms).toBeLessThanOrEqual(2)
      expect(m.long.ms).toBeLessThanOrEqual(longTarget)
      expect(m.open.longest).toBeLessThanOrEqual(16 + m.long.ms)
      expect(m.bytesPerRow).toBeLessThanOrEqual(64)
      expect(m.heapMb).toBeLessThanOrEqual(100)
    }, 600_000)
  }

  it('runs as many statements for the same formulas at every size', () => {
    const counts = [...results.values()].map((m) => [m.quiet.runs, m.short.runs, m.long.runs, m.open.runs])
    expect(counts.length).toBe(SIZES.length)
    for (const count of counts) expect(count).toEqual(counts[0])
  })
})
