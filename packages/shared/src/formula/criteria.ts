// A criterion, as `SUMIF` and `COUNTIF` read it (FX1,
// docs/plans/fx1-the-formula-language.md §6): a value matches by equality;
// text starting with `=`, `<>`, `<`, `>`, `<=` or `>=` compares by that
// operator. Text matches whole, without regard to case, with `*`, `?` and
// `~` as wildcards. `<>` matches every value that isn't equal, empty and
// other kinds included.

import type { FormulaValue } from '../types/formula.js'
import { readNumber } from './numbers.js'
import { asNumberIfBoolean, compareText, compareValues, holds, num, readDay, text, type ComparisonOp } from './values.js'
import { present } from '../present'

/** A wildcard pattern as regular expression source: `*` any run, `?` any one character, `~` making the next one plain. Null when it holds none. */
export function wildcardSource(pattern: string): string | null {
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
  return source
}

function wildcard(pattern: string): RegExp | null {
  const source = wildcardSource(pattern)
  return source === null ? null : new RegExp(`^${source}$`, 'iu')
}

const isEmptyValue = (item: FormulaValue): boolean => item.kind === 'empty' || (item.kind === 'text' && item.value === '')

/** What a criterion's text after its operator compares against: a number, a truth as 1 or 0, a day, or the text. */
function operandOf(rest: string, mark: '.' | ','): FormulaValue {
  const n = readNumber(rest, mark)
  if (n !== null) return num(n)
  const upper = rest.toUpperCase()
  if (upper === 'TRUE' || upper === 'FALSE') return num(upper === 'TRUE' ? 1 : 0)
  return readDay(rest) ?? text(rest)
}

/** The test a criterion makes of each item. Booleans are the numbers 1 and 0 here, as LibreOffice matches them. */
export function criterion(given: FormulaValue, mark: '.' | ','): (item: FormulaValue) => boolean {
  const c = asNumberIfBoolean(given)
  if (c.kind !== 'text') {
    if (c.kind === 'empty') return (item) => item.kind === 'empty' || (item.kind === 'text' && item.value === '')
    return (item) => asNumberIfBoolean(item).kind === c.kind && compareValues(item, c) === 0
  }
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/su.exec(c.value) ?? []
  const op = (m[1] ?? '=') as ComparisonOp
  const rest = m[2] ?? ''
  if (rest === '') {
    if (op === '=') return isEmptyValue
    if (op === '<>') return (item) => !isEmptyValue(item)
    return () => false
  }
  const operand = operandOf(rest, mark)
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
