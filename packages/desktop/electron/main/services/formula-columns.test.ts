// A property column's numbers kept as its rows change (FX4 step 7,
// docs/plans/fx4-formulas-in-fields.md): after every change of a walk, what the
// column keeps equals a read of its rows in order, its text rows counted by
// their kind, and its hash order finds every row by its hash.

import { describe, expect, it } from 'vitest'
import { approxAdd } from '@aleph/shared'
import { seeded } from '../../../test-support/writer-workspace.js'
import { CELL_EMPTY, CELL_FORMULA, CELL_NUMBER, CELL_TEXT, CELL_VALUE, type Cell } from './formula-cells.js'
import { ASK, CELL_STALE, ColumnsBuilder, FieldColumn, KeptList, rowHash } from './formula-columns.js'

interface Numbers {
  count: number
  sum: number
  min: number
  max: number
  texts: number
}

/** The column's numbers read row by row, as SUM, COUNT, COUNTA, MIN and MAX read them, its text rows counted; null when a row is anything else. */
function scanned(c: FieldColumn): Numbers | null {
  let sum = 0
  let count = 0
  let texts = 0
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < c.length; i++) {
    const kind = c.kinds[i]
    if (kind === CELL_EMPTY) continue
    if (kind === CELL_TEXT) {
      texts++
      continue
    }
    if (kind !== CELL_NUMBER) return null
    const n = c.nums[i] ?? 0
    sum = approxAdd(sum, n)
    count++
    min = Math.min(min, n)
    max = Math.max(max, n)
  }
  return count === 0 ? { count, sum: 0, min: 0, max: 0, texts } : { count, sum, min, max, texts }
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
        if (r < 0.14) return { kind: CELL_VALUE, value: { kind: 'boolean', value: true } }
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
        const shown = (n: Numbers | null) => (n === null ? null : [n.count, n.sum, n.min, n.max, n.texts])
        expect(shown(kept), `step ${String(step)}`).toEqual(shown(read))
        const unfound = [...c.kinds.keys()].filter((i) => c.kinds[i] !== CELL_STALE && !c.rowsHashed(c.hashes[i] ?? 0).includes(i))
        expect(unfound, `step ${String(step)}`).toEqual([])
      }
    })
  }

  it('holds no text: a stored row that is text asks its block, a computed one keeps its own', () => {
    const words: Cell = { kind: CELL_VALUE, value: { kind: 'text', value: 'words' } }
    const stored = new FieldColumn('def', false, 2)
    stored.set(0, words, null, 3)
    stored.set(1, { kind: CELL_VALUE, value: { kind: 'date', day: '2026-12-09', minutes: 90 } }, null, 4)
    expect(stored.cellAt(0)).toBe(ASK)
    expect(stored.asks(0)).toBe(true)
    expect(stored.cellAt(1)).toEqual({ cell: { kind: CELL_VALUE, value: { kind: 'date', day: '2026-12-09', minutes: 90 } } })
    expect(stored.asks(1)).toBe(false)
    const computed = new FieldColumn('def', true, 2)
    computed.set(0, words, null, 0)
    computed.set(1, { kind: CELL_VALUE, value: { kind: 'error', code: '#REF!', why: 'cycle' } }, null, 0)
    expect(computed.cellAt(0)).toEqual({ cell: words })
    expect(computed.cellAt(1)).toEqual({ cell: { kind: CELL_VALUE, value: { kind: 'error', code: '#REF!', why: 'cycle' } } })
    expect(computed.asks(0)).toBe(false)
    // Its text kept through a splice, and let go when the row is set again.
    computed.splice(Int32Array.from([1, 0]), 2)
    expect(computed.cellAt(1)).toEqual({ cell: words })
    computed.set(1, { kind: CELL_NUMBER, num: 4 }, null, 0)
    expect(computed.cellAt(1)).toEqual({ cell: { kind: CELL_NUMBER, num: 4 } })
  })
})

describe('a list’s numbers', () => {
  /** A list of rows holding `cells`, their ids `r0`, `r1`…, and the columns a read of `more` gives. */
  const columnsOf = (cells: readonly Cell[], from = 0) => {
    const out = new ColumnsBuilder(rowHash)
    cells.forEach((cell, k) => {
      out.push(`r${String(from + k)}`, from + k + 1, cell)
    })
    return out.done()
  }
  const text: Cell = { kind: CELL_VALUE, value: { kind: 'text', value: 'a word' } }
  const five: Cell = { kind: CELL_NUMBER, num: 5 }
  const never = () => false

  it('are made with the first row that holds one: a list of words keeps none', () => {
    const list = new KeptList('words')
    list.set(columnsOf([text, { kind: CELL_EMPTY }, { kind: CELL_NUMBER, num: 0 }, text]))
    expect(list.nums).toHaveLength(0)
    expect(list.cellAt(2, never)).toEqual({ kind: CELL_NUMBER, num: 0 })
    expect(list.cellAt(0, never)).toBe(ASK)
    // A row taken out and a row of words put in: still none.
    list.splice(new Set([1]), [{ at: 0, from: columnsOf([text], 10), j: 0 }])
    expect(list.nums).toHaveLength(0)
    expect(list.length).toBe(4)
    // A row set to a number makes them, every other row's zero.
    list.setCell(3, 'r3', five)
    expect(list.nums).toHaveLength(4)
    expect([0, 1, 2, 3].map((i) => list.cellAt(i, never))).toEqual([ASK, ASK, { kind: CELL_NUMBER, num: 0 }, five])
  })

  it('are made by a row put in that holds one, and kept from then on', () => {
    const list = new KeptList('words')
    list.set(columnsOf([text, text]))
    list.splice(new Set(), [{ at: 1, from: columnsOf([five], 10), j: 0 }])
    expect([...list.nums]).toEqual([0, 5, 0])
    list.splice(new Set([1]), [])
    expect([...list.nums]).toEqual([0, 0])
    expect(columnsOf([text, five]).nums).toHaveLength(2)
  })
})

describe('a list’s rows put in and taken out (FX4 step 7)', () => {
  interface Row {
    id: string
    rowid: number
    cell: Cell
    /** The stored column's number and its value block's hash, the computed column's number; null while stale. */
    stored: { num: number; hash: number } | null
    computed: number | null
  }
  /** A hash that many rows share. */
  const weak = (id: string) => Number(id.slice(1)) % 5
  /** The rows' indexes by hash, then by index: what a hash order holds. */
  const ordered = (hashes: readonly number[]) => hashes.map((_, i) => i).sort((a, b) => (hashes[a] ?? 0) - (hashes[b] ?? 0) || a - b)

  for (const seed of [0x51, 0x52, 0x53]) {
    it(`hold every array and each hash order to the rows themselves, after each of 300 splices and sets (seed ${seed.toString(16)})`, () => {
      const rnd = seeded(seed)
      const pick = (n: number) => Math.floor(rnd() * n)
      let made = 0
      const fresh = (): Row => {
        const k = made++
        const cell: Cell =
          k % 7 === 3
            ? { kind: CELL_FORMULA }
            : k % 3 === 0
              ? { kind: CELL_VALUE, value: { kind: 'text', value: 'a word' } }
              : { kind: CELL_NUMBER, num: k % 4 }
        return { id: `r${String(k)}`, rowid: 1000 + k, cell, stored: null, computed: null }
      }
      const columnsOf = (rows: readonly Row[]) => {
        const out = new ColumnsBuilder(weak)
        for (const row of rows) out.push(row.id, row.rowid, row.cell)
        return out.done()
      }
      let model: Row[] = Array.from({ length: 12 }, fresh)
      const list = new KeptList('list')
      list.set(columnsOf(model))
      const stored = new FieldColumn('stored', false, list.length)
      const computed = new FieldColumn('computed', true, list.length)
      list.columns.set('stored', stored)
      list.columns.set('computed', computed)

      const check = (step: number) => {
        const at = `step ${String(step)}`
        expect([...list.rowids], at).toEqual(model.map((row) => row.rowid))
        expect([...list.hashes], at).toEqual(model.map((row) => weak(row.id)))
        expect([...list.order], at).toEqual(ordered(model.map((row) => weak(row.id))))
        expect(
          model.map((_, i) => list.cellAt(i, () => true)),
          at,
        ).toEqual(model.map((row) => (row.cell.kind === CELL_VALUE ? ASK : row.cell)))
        expect(
          [...list.formulaAt].sort((a, b) => a[0] - b[0]),
          at,
        ).toEqual(model.flatMap((row, i) => (row.cell.kind === CELL_FORMULA ? [[i, row.id]] : [])))
        expect([...list.formulaRows].sort(), at).toEqual(model.flatMap((row) => (row.cell.kind === CELL_FORMULA ? [row.id] : [])).sort())
        for (const [column, of] of [
          [stored, (row: Row) => row.stored?.num ?? null],
          [computed, (row: Row) => row.computed],
        ] as const) {
          expect(column.length, at).toBe(model.length)
          expect(
            model.map((_, i) => column.cellAt(i)),
            at,
          ).toEqual(model.map((row) => (of(row) === null ? null : { cell: { kind: CELL_NUMBER, num: of(row) } })))
          expect(column.stale, at).toBe(model.filter((row) => of(row) === null).length)
          expect(column.staleRows(), at).toEqual(model.flatMap((row, i) => (of(row) === null ? [i] : [])))
          const numbers = column.numbersUpTo(column.length)
          const held = model.flatMap((row) => of(row) ?? [])
          // No numbers while a row is stale; their sum once none is.
          expect(numbers?.sum ?? null, at).toBe(held.length < model.length ? null : held.reduce((a, b) => a + b, 0))
        }
        // The stored column finds each row by its value block's hash, whatever was moved since.
        expect(
          model.flatMap((row, i) => (row.stored !== null && !stored.rowsHashed(row.stored.hash).includes(i) ? [i] : [])),
          at,
        ).toEqual([])
      }

      check(0)
      for (let step = 1; step <= 300; step++) {
        const what = pick(10)
        const version = list.version
        const splices = what < 6 || model.length < 4
        if (splices) {
          // A splice: a few rows out and in (moved in place), or many (made again).
          const many = what === 0
          const out = new Set<number>()
          for (let k = pick(many ? 6 : 3); k > 0 && out.size < model.length; k--) out.add(pick(model.length))
          const kept = model.filter((_, i) => !out.has(i))
          const rowsIn = Array.from({ length: many ? 3 + pick(4) : pick(3) }, fresh)
          const from = columnsOf(rowsIn)
          const places = rowsIn.map(() => pick(kept.length + 1))
          list.splice(
            out,
            rowsIn.map((_, j) => ({ at: places[j] ?? 0, from, j })),
          )
          const next: Row[] = []
          for (let i = 0; i <= kept.length; i++) {
            rowsIn.forEach((row, j) => {
              if (places[j] === i) next.push(row)
            })
            const row = kept[i]
            if (row !== undefined) next.push(row)
          }
          model = next
        } else if (what < 9) {
          // A row of a column read or worked out.
          const i = pick(model.length)
          const row = model[i]
          if (row === undefined) continue
          if (what === 6) {
            row.computed = pick(50)
            computed.set(i, { kind: CELL_NUMBER, num: row.computed }, null, 0)
          } else {
            row.stored = { num: pick(50), hash: pick(4) }
            stored.set(i, { kind: CELL_NUMBER, num: row.stored.num }, null, row.stored.hash)
          }
        } else {
          // A row's own cell written.
          const i = pick(model.length)
          const row = model[i]
          if (row === undefined) continue
          row.cell = { kind: CELL_NUMBER, num: pick(9) }
          list.setCell(i, row.id, row.cell)
        }
        // A splice counts as a change of the list's rows, so a read out for the rows before it lands on none.
        expect(list.version > version, `step ${String(step)}`).toBe(splices)
        check(step)
      }
      expect(model.length).toBeGreaterThan(0)
    })
  }
})
