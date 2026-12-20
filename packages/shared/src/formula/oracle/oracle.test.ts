// The evaluator held to LibreOffice (FX1, docs/plans/fx1-the-formula-language.md §7).
// `oracle.json` is LibreOffice's answer to each formula of the corpus,
// built by `pnpm oracle` where LibreOffice is installed; this test needs
// none. An entry where Aleph differs on purpose is held to its own answer.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../../org-label.js'
import type { FormulaValue } from '../../types/formula.js'
import { evaluateText, oneValue } from '../evaluate.js'
import { approxEqual } from '../numbers.js'
import { DOT, testWorld, type TestNode } from '../test-world.js'
import { date, fail } from '../values.js'
import { ORACLE_CORPUS, ORACLE_LISTS, ORACLE_TODAY, ORACLE_VALUES, type OracleCell } from './corpus.js'
import { present } from '../../present.js'

type Answer =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'date'; day: string; minutes?: number }
  | { kind: 'error'; code: string }
  | { kind: 'other'; raw: string }

const oracle = JSON.parse(readFileSync(new URL('./oracle.json', import.meta.url), 'utf8')) as {
  libreoffice: string
  today: string
  results: Array<{ formula: string; result: Answer }>
}

/** LibreOffice's own error numbers, as the spreadsheets' tokens. */
const LIBREOFFICE_ERRORS: Readonly<Record<string, string>> = {
  'Err:502': '#VALUE!', // an argument out of its range: a count below one, a format or a pattern it can't read
  'Err:504': '#VALUE!', // an argument of the wrong kind
}

function cellValue(c: OracleCell): FormulaValue | undefined {
  if (c === null) return undefined
  if (typeof c === 'number' || typeof c === 'string') return undefined
  if (typeof c === 'boolean') return { kind: 'boolean', value: c }
  if ('date' in c) return date(c.date)
  return c.error === '#DIV/0!' ? fail('#DIV/0!', 'division-by-zero') : fail('#VALUE!', 'not-a-number')
}

function node(c: OracleCell): TestNode {
  if (c === null) return {}
  if (typeof c === 'number' || typeof c === 'string') return { value: c }
  return { value: present(cellValue(c)) }
}

/** The corpus's lists and values as nodes: a list a node of plain text holding a row per item. */
function world() {
  const nodes: Record<string, TestNode> = {}
  for (const [name, items] of Object.entries(ORACLE_LISTS)) {
    const rows = items.map((_, i) => `${name}.${i}`)
    nodes[name] = { value: name, rows }
    items.forEach((c, i) => (nodes[`${name}.${i}`] = node(c)))
  }
  for (const [name, c] of Object.entries(ORACLE_VALUES)) nodes[name] = node(c)
  return testWorld({ self: 'formula', nodes, today: ORACLE_TODAY })
}

/** A corpus formula in Aleph's syntax: each `@L1` and `@V1` a link. */
function aleph(formula: string): string {
  return formula.replace(/@([LV]\d+)/gu, (_, name: string) => formatOrgLink(name, name))
}

/** A value in the corpus's words: a number, "text", TRUE, a day, an error's code. */
function show(v: FormulaValue): string {
  switch (v.kind) {
    case 'number':
      return String(v.value)
    case 'text':
      return JSON.stringify(v.value)
    case 'boolean':
      return v.value ? 'TRUE' : 'FALSE'
    case 'date':
      return v.minutes === undefined ? v.day : `${v.day}+${v.minutes}m`
    case 'error':
      return v.code
    case 'empty':
      return 'empty'
  }
}

function matches(v: FormulaValue, a: Answer): boolean {
  switch (a.kind) {
    case 'number':
      return v.kind === 'number' && (approxEqual(v.value, a.value) || Math.abs(v.value - a.value) <= 1e-12 * Math.max(1, Math.abs(a.value)))
    case 'text':
      return v.kind === 'text' && v.value === a.value
    case 'boolean':
      return v.kind === 'boolean' && v.value === a.value
    case 'date':
      return v.kind === 'date' && v.day === a.day && v.minutes === a.minutes
    case 'error':
      return v.kind === 'error' && v.code === (LIBREOFFICE_ERRORS[a.code] ?? a.code)
    case 'other':
      return false
  }
}

describe('the oracle', () => {
  it('is built from this corpus', () => {
    expect(oracle.today).toBe(ORACLE_TODAY)
    expect(oracle.results.map((r) => r.formula), 'the corpus changed: run `pnpm oracle` in packages/shared').toEqual(
      ORACLE_CORPUS.map((e) => e.formula),
    )
  })

  it.each(ORACLE_CORPUS.map((e, i) => [e.formula, e, present(oracle.results[i]).result] as const))(
    '%s',
    (_formula, entry, answer) => {
      const result = evaluateText(aleph(entry.formula), world(), DOT)
      expect(result).not.toBeNull()
      const v = oneValue(present(result).value)
      // An entry with an answer of its own says what Aleph shows, and LibreOffice must differ.
      expect(show(v), entry.why).toBe(entry.aleph ?? show(v))
      const why = entry.aleph === undefined ? `Aleph ${show(v)}, LibreOffice ${JSON.stringify(answer)}` : `LibreOffice agrees, so ${entry.formula} needs no answer of its own`
      expect(matches(v, answer), why).toBe(entry.aleph === undefined)
    },
  )
})
