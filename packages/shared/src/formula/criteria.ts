// A criterion, as `SUMIF` and `COUNTIF` read it (FX1,
// docs/plans/fx1-the-formula-language.md §6): a value matches by equality;
// text starting with `=`, `<>`, `<`, `>`, `<=` or `>=` compares by that
// operator. Text matches whole, without regard to case, with `*`, `?` and
// `~` as wildcards. `<>` matches every value that isn't equal, empty and
// other kinds included.

import type { FormulaValue } from '../types/formula.js'
import { readNumber } from './numbers.js'
import { asNumberIfBoolean, compareText, compareValues, num, readDay, text } from './values.js'
import { present } from '../present'

type Op = '=' | '<>' | '<' | '>' | '<=' | '>='

function wildcard(pattern: string): RegExp | null {
  if (!/[*?~]/u.test(pattern)) return null
  let source = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = present(pattern[i])
    if (c === '~' && i + 1 < pattern.length) {
      source += present(pattern[++i]).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    } else if (c === '*') {
      source += '.*'
    } else if (c === '?') {
      source += '.'
    } else {
      source += c.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    }
  }
  return new RegExp(`^${source}$`, 'iu')
}

function holds(op: Op, c: -1 | 0 | 1): boolean {
  switch (op) {
    case '=':
      return c === 0
    case '<>':
      return c !== 0
    case '<':
      return c < 0
    case '>':
      return c > 0
    case '<=':
      return c <= 0
    case '>=':
      return c >= 0
  }
}

/** The test a criterion makes of each item. Booleans are the numbers 1 and 0 here, as LibreOffice matches them. */
export function criterion(given: FormulaValue, mark: '.' | ','): (item: FormulaValue) => boolean {
  const c = asNumberIfBoolean(given)
  if (c.kind !== 'text') {
    if (c.kind === 'empty') return (item) => item.kind === 'empty' || (item.kind === 'text' && item.value === '')
    return (item) => asNumberIfBoolean(item).kind === c.kind && compareValues(item, c) === 0
  }
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/su.exec(c.value) ?? []
  const op = (m[1] ?? '=') as Op
  const rest = m[2] ?? ''
  if (rest === '') {
    const empty = (item: FormulaValue): boolean => item.kind === 'empty' || (item.kind === 'text' && item.value === '')
    if (op === '=') return empty
    if (op === '<>') return (item) => !empty(item)
    return () => false
  }
  const n = readNumber(rest, mark)
  const upper = rest.toUpperCase()
  const operand: FormulaValue =
    n !== null ? num(n) : upper === 'TRUE' || upper === 'FALSE' ? num(upper === 'TRUE' ? 1 : 0) : (readDay(rest) ?? text(rest))
  if (operand.kind === 'text') {
    const re = op === '=' || op === '<>' ? wildcard(rest) : null
    return (item) => {
      if (item.kind !== 'text') return op === '<>'
      const c = re !== null ? (re.test(item.value) ? 0 : 1) : compareText(item.value, rest)
      return holds(op, c)
    }
  }
  return (item) => {
    if (asNumberIfBoolean(item).kind !== operand.kind) return op === '<>'
    const c = compareValues(item, operand)
    return typeof c === 'number' && holds(op, c)
  }
}
