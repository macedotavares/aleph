// A formula's text as the file keeps it, and as it is shown (FX1,
// docs/plans/fx1-the-formula-language.md §3; FX2, docs/plans/fx2-formula-rows.md
// 2.1): function names, positional words and booleans in capitals, `;`
// between arguments and a point in numbers in the file, the workspace's
// separator and decimal mark on screen. Everything else stays as typed:
// links, text, spacing.

import type { FormulaOptions, FormulaWord } from '../types/formula.js'
import type { NumbersSettings } from '../types/workspace.js'
import { FORMULA_FUNCTIONS } from './functions.js'
import { FormulaSyntaxError, lexFormula, type Token } from './lex.js'
import { ANCESTOR, FORMULA_WORDS, splitFormula } from './parse.js'

/** How the file writes a formula, whatever the workspace's marks: a point, and `;` between arguments. */
export const FILE_FORMULA_OPTIONS: FormulaOptions = { decimalMark: '.', separator: ';' }

/** What a token is written as, or null when it stays as typed. */
function rewritten(token: Token, text: string, from: '.' | ',', separator: ';' | ',', mark: '.' | ','): string | null {
  const written = text.slice(token.from, token.to)
  if (token.t === 'ident') {
    const upper = token.name.toUpperCase()
    const known = FORMULA_FUNCTIONS.has(upper) || upper === ANCESTOR || FORMULA_WORDS.has(upper as FormulaWord) || upper === 'TRUE' || upper === 'FALSE'
    return known && upper !== token.name ? upper : null
  }
  if (token.t === 'sep') return written === separator ? null : separator
  if (token.t === 'num' && from !== mark && written.includes(from)) return written.replace(from, mark)
  return null
}

/** `text`, lexed by `from`, written with names in capitals, `separator` between arguments and `mark` in numbers. */
function rewrite(text: string, from: FormulaOptions, separator: ';' | ',', mark: '.' | ','): string {
  const split = splitFormula(text)
  if (split === null) return text
  let tokens
  try {
    tokens = lexFormula(text, split.bodyFrom, from)
  } catch (e) {
    if (e instanceof FormulaSyntaxError) return text
    throw e
  }
  let out = ''
  let at = 0
  for (const token of tokens) {
    const next = rewritten(token, text, from.decimalMark, separator, mark)
    if (next === null) continue
    out += text.slice(at, token.from) + next
    at = token.to
  }
  return out + text.slice(at)
}

/** The text the file keeps from a text typed at the workspace's marks: names in capitals, `;` between arguments, a point in numbers. */
export function canonicalFormula(text: string, options: FormulaOptions): string {
  return rewrite(text, options, ';', '.')
}

/** The text shown and edited from the file's: names in capitals, the workspace's separator and decimal mark. */
export function displayFormula(text: string, options: FormulaOptions): string {
  return rewrite(text, FILE_FORMULA_OPTIONS, options.decimalMark === '.' ? options.separator : ';', options.decimalMark)
}

/** The workspace's options for a decimal mark, the separator the spreadsheets use with it. */
export function formulaOptionsFor(decimalMark: '.' | ','): FormulaOptions {
  return { decimalMark, separator: decimalMark === ',' ? ';' : ',' }
}

/** The workspace's formula options from its numbers settings: a point and `,` while it records none. */
export function formulaOptionsOfNumbers(numbers: NumbersSettings | null): FormulaOptions {
  return numbers === null ? formulaOptionsFor('.') : { decimalMark: numbers.decimalMark, separator: numbers.separator }
}
