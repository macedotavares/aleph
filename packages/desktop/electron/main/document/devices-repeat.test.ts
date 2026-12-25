// Two runs of a seed of the walk apart end alike (backlog #61): each device's
// index, row for row with every id, its document and the files it saves read
// the same at the end of every round. The walk seeds every random source the
// app draws from and pins the clock (`test-support/seeded-sources.ts`), so a
// failing seed of the walk fails the same way at every run, and can be traced.

import { describe, expect, it } from 'vitest'
import type { Database } from 'better-sqlite3'
import { renderWorkspace } from '../org-sync/sync.js'
import type { BucketStore } from './store.js'
import { documentState } from './test-support.js'
import type { Device } from '../../../test-support/devices.js'
import { walkApart } from '../../../test-support/walk-apart.js'

/** Every table of the index, each row as JSON with its blobs in hex, the rows sorted. */
function tables(db: Database): string[] {
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all() as string[]
  return names.flatMap((name) => {
    const rows = db.prepare(`SELECT * FROM "${name}"`).all() as Array<Record<string, unknown>>
    const json = rows.map((row) => JSON.stringify(row, (_, v: unknown) => (Buffer.isBuffer(v) ? v.toString('hex') : v)))
    return json.sort().map((line) => `${name} ${line}`)
  })
}

/** What a device holds at a round's end: its index's rows, its document and the files it saves. */
function dump(d: Device): string[] {
  const store: BucketStore = d.doc.store
  return [
    ...tables(d.ctx.db),
    `document ${JSON.stringify(documentState(store))}`,
    ...renderWorkspace(d.ctx.db)
      .text.split('\n')
      .map((l) => `file ${l}`),
  ]
}

/** Each round's dumps, a's then b's, from one run of `seed`. */
async function run(seed: number): Promise<string[][]> {
  const rounds: string[][] = []
  await walkApart(seed, {
    steps: STEPS,
    holds: false,
    load: false,
    after: (_, a, b) => rounds.push([...dump(a).map((l) => `a ${l}`), ...dump(b).map((l) => `b ${l}`)]),
  })
  return rounds
}

/** The lines one round's dump holds and the other's doesn't, a few of each. */
function apart(one: readonly string[], two: readonly string[]): string[] {
  const inTwo = new Set(two)
  const inOne = new Set(one)
  return [
    ...one
      .filter((l) => !inTwo.has(l))
      .slice(0, 5)
      .map((l) => `- ${l}`),
    ...two
      .filter((l) => !inOne.has(l))
      .slice(0, 5)
      .map((l) => `+ ${l}`),
  ]
}

// Longer, more seeds: `REPEAT_SEEDS=6 REPEAT_STEPS=300` (about a minute).
const SEEDS = Number(process.env['REPEAT_SEEDS'] ?? 3)
const STEPS = Number(process.env['REPEAT_STEPS'] ?? 60)

describe('the walk apart, run twice (backlog #61)', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => i))(
    'ends every round alike at each run of a seed (seed %i)',
    async (seed) => {
      const one = await run(seed)
      const two = await run(seed)
      expect(two.length).toBe(one.length)
      const first = one.findIndex((round, i) => apart(round, two[i] ?? []).length > 0)
      expect(first === -1 ? [] : [`round ${first}`, ...apart(one[first] ?? [], two[first] ?? [])]).toEqual([])
    },
    300_000,
  )
})
