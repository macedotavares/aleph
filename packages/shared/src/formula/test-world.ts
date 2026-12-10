// A world held in memory, for the formula tests and the oracle's: nodes by
// id, each a value, a formula evaluated on demand (a cycle answering
// `#REF!`), rows, the rows above it, fields, or gone. A tag node lists its
// carriers, which stand as its rows (FX4); a node without a field reads it
// as empty, as a node without the property does. With `across`, a list's
// rows, or a field across them, are read at once, as a column (FX4 step 7).

import type { FormulaColumn, FormulaOptions, FormulaValue, FormulaWorld } from '../types/formula.js'
import { approxAdd } from './numbers.js'
import { evaluateText } from './evaluate.js'
import { EMPTY, ERRORS, num, text } from './values.js'

export interface TestNode {
  readonly value?: FormulaValue | number | string
  readonly formula?: string
  readonly rows?: readonly string[]
  readonly above?: readonly string[]
  readonly fields?: Readonly<Record<string, FormulaValue | number | string>>
  /** A tag's nodes, which a link to it yields where a list is taken (FX4 2.13). */
  readonly carriers?: readonly string[]
  readonly gone?: true
}

export interface TestWorldSpec {
  readonly self?: string
  readonly nodes?: Readonly<Record<string, TestNode>>
  readonly today?: string
  /** Lists, and fields across them, read at once, as columns. */
  readonly across?: true
}

/** Counts of what the evaluator asked the world, for tests that count rather than time. */
export interface WorldCounts {
  value: number
  rows: number
}

/** Items as a column: its numbers at once when every item is a number, text or empty. */
function columnOf(items: readonly FormulaValue[]): FormulaColumn {
  return {
    length: items.length,
    at: (i) => items[i] ?? EMPTY,
    numbers() {
      let sum = 0
      let count = 0
      let texts = 0
      let min = Infinity
      let max = -Infinity
      for (const v of items) {
        if (v.kind === 'empty') continue
        if (v.kind === 'text') {
          texts++
          continue
        }
        if (v.kind !== 'number') return null
        sum = approxAdd(sum, v.value)
        count++
        min = Math.min(min, v.value)
        max = Math.max(max, v.value)
      }
      return count === 0 ? { count, sum, min: 0, max: 0, texts } : { count, sum, min, max, texts }
    },
  }
}

function asValue(v: FormulaValue | number | string | undefined): FormulaValue {
  if (v === undefined) return EMPTY
  if (typeof v === 'number') return num(v)
  if (typeof v === 'string') return text(v)
  return v
}

export const DOT: FormulaOptions = { decimalMark: '.', separator: ',' }

export function testWorld(
  spec: TestWorldSpec,
  options: FormulaOptions = DOT,
  counts: WorldCounts = { value: 0, rows: 0 },
  visiting: ReadonlySet<string> = new Set(),
): FormulaWorld {
  const nodes = spec.nodes ?? {}
  const self = spec.self ?? 'self'
  const world: FormulaWorld = {
    self,
    today: spec.today ?? '2026-12-01',
    value(id) {
      counts.value++
      const node = nodes[id]
      if (node === undefined || node.gone === true) return ERRORS.trashed
      if (node.formula !== undefined) {
        if (visiting.has(String(id))) return ERRORS.cycle
        const inner = testWorld({ ...spec, self: String(id) }, options, counts, new Set([...visiting, String(id)]))
        return evaluateText(node.formula, inner, options)?.value ?? ERRORS.parse
      }
      return asValue(node.value)
    },
    isFormula: (id) => nodes[id]?.formula !== undefined,
    rows(id) {
      counts.rows++
      const node = nodes[id]
      if (node === undefined || node.gone === true) return null
      return node.carriers ?? node.rows ?? []
    },
    above: (id) => nodes[id]?.above ?? [],
    field: (id, field) => asValue(nodes[id]?.fields?.[field]),
  }
  if (spec.across === true) {
    world.across = (of, field) => {
      const rows = of === null ? world.above(self) : world.rows(of)
      return rows === null ? null : columnOf(rows.filter((row) => row !== self).map((row) => (field === null ? world.value(row) : world.field(row, field))))
    }
  }
  return world
}
