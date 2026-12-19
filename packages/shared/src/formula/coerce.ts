// A value read as the kind an argument takes (FX1): a number, or a test.

import type { FormulaValue } from '../types/formula.js'
import { readNumber } from './numbers.js'
import { ERRORS, type ErrorValue } from './values.js'

/** A value read as a number where one is required; a date is no number. */
export function toNumber(v: FormulaValue, mark: '.' | ','): number | ErrorValue {
  switch (v.kind) {
    case 'number':
      return v.value
    case 'boolean':
      return v.value ? 1 : 0
    case 'empty':
      return 0
    case 'text': {
      const n = readNumber(v.value, mark)
      return n ?? ERRORS.notNumber
    }
    case 'date':
      return ERRORS.wrongType
    case 'error':
      return v
  }
}

/** A value read as a test: a boolean, a number other than 0, `TRUE` or `FALSE` as text. */
export function toBoolean(v: FormulaValue): boolean | ErrorValue {
  switch (v.kind) {
    case 'boolean':
      return v.value
    case 'number':
      return v.value !== 0
    case 'empty':
      return false
    case 'text': {
      const u = v.value.toUpperCase()
      if (u === 'TRUE' || u === 'FALSE') return u === 'TRUE'
      return ERRORS.wrongType
    }
    case 'date':
      return ERRORS.wrongType
    case 'error':
      return v
  }
}
