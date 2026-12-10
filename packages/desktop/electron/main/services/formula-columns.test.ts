// A property column's numbers kept as its rows change (FX4 step 7,
// docs/plans/fx4-formulas-in-fields.md): after every change of a walk, what the
// column keeps equals a read of its rows in order, and its hash order finds
// every row by its hash.

import { describe, expect, it } from 'vitest'
import { approxAdd } from '@aleph/shared'
import { seeded } from '../../../test-support/writer-workspace.js'
import { CELL_EMPTY, CELL_NUMBER, CELL_VALUE, type Cell } from './formula-cells.js'
import { CELL_STALE, FieldColumn } from './formula-columns.js'

/** The column's numbers read row by row, as SUM, COUNT, MIN and MAX read them; null when a row is anything else. */
function scanned(c: FieldColumn): { count: number; sum: number; min: number; max: number } | null {
  let sum = 0
  let count = 0
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < c.length; i++) {
    const kind = c.kinds[i]
    if (kind === CELL_EMPTY) continue
    if (kind !== CELL_NUMBER) return null
    const n = c.nums[i] ?? 0
    sum = approxAdd(sum, n)
    count++
    min = Math.min(min, n)
    max = Math.max(max, n)
  }
  return count === 0 ? { count, sum: 0, min: 0, max: 0 } : { count, sum, min, max }
}

describe('a property column', () => {
  for (const seed of [0x7c01, 0x7c02, 0x7c03]) {
    it(`keeps its numbers, by each row's change alone, equal to a read of its rows in order (seed ${seed.toString(16)})`, () => {
      const random = seeded(seed)
      const pick = (n: number) => Math.floor(random() * n)
      const c = new FieldColumn('def', false, 40)
      const cellOf = (): Cell => {
        const r = random()
        if (r < 0.1) return { kind: CELL_EMPTY }
        if (r < 0.13) return { kind: CELL_VALUE, value: { kind: 'text', value: 'words' } }
        if (r < 0.16) return { kind: CELL_NUMBER, num: 0.5 + pick(9) }
        return { kind: CELL_NUMBER, num: pick(60) - 20 }
      }
      for (let i = 0; i < c.length; i++) c.set(i, { kind: CELL_NUMBER, num: pick(50) }, null, pick(7))
      for (let step = 0; step < 400; step++) {
        const r = random()
        if (r < 0.5) c.set(pick(c.length), cellOf(), null, pick(7))
        else if (r < 0.7) c.staleRow(pick(c.length))
        else if (r < 0.85) {
          // Rows taken out and put in, as a tag's carriers change.
          const n = c.length - 1 + pick(3)
          const moved = new Int32Array(c.length).fill(-1)
          const gone = pick(c.length)
          let w = 0
          for (let i = 0; i < c.length; i++) if (i !== gone && w < n) moved[i] = w++
          c.splice(moved, n)
        } else for (const i of c.staleRows()) c.set(i, { kind: CELL_NUMBER, num: pick(40) }, null, pick(7))
        const kept = c.numbersUpTo(c.length)
        const read = c.stale > 0 ? null : scanned(c)
        const shown = (n: { count: number; sum: number; min: number; max: number } | null) => (n === null ? null : [n.count, n.sum, n.min, n.max])
        expect(shown(kept), `step ${String(step)}`).toEqual(shown(read))
        const unfound = [...c.kinds.keys()].filter((i) => c.kinds[i] !== CELL_STALE && !c.rowsHashed(c.hashes[i] ?? 0).includes(i))
        expect(unfound, `step ${String(step)}`).toEqual([])
      }
    })
  }
})
