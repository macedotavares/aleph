// A formula's text as the file keeps it, and as it is shown (FX1,
// docs/plans/fx1-the-formula-language.md §3): function names, positional
// words and booleans in capitals, and `;` between arguments in the file, the
// workspace's separator on screen. Everything else stays as typed: links,
// text, spacing, numbers in the workspace's decimal mark.

import type { FormulaOptions, FormulaWord } from '../types/formula.js'
import { FORMULA_FUNCTIONS } from './functions.js'
import { FormulaSyntaxError, lexFormula } from './lex.js'
import { FORMULA_WORDS, splitFormula } from './parse.js'

function rewrite(text: string, options: FormulaOptions, separator: ';' | ','): string {
  const split = splitFormula(text)
  if (split === null) return text
  let tokens
  try {
    tokens = lexFormula(text, split.bodyFrom, options)
  } catch (e) {
    if (e instanceof FormulaSyntaxError) return text
    throw e
  }
  let out = ''
  let at = 0
  for (const token of tokens) {
    if (token.t === 'ident') {
      const upper = token.name.toUpperCase()
      const known =
        FORMULA_FUNCTIONS.has(upper) || FORMULA_WORDS.has(upper as FormulaWord) || upper === 'TRUE' || upper === 'FALSE'
      if (!known || upper === token.name) continue
      out += text.slice(at, token.from) + upper
      at = token.to
    } else if (token.t === 'sep' && text[token.from] !== separator) {
      out += text.slice(at, token.from) + separator
      at = token.to
    }
  }
  return out + text.slice(at)
}

/** The text the file keeps: names in capitals, `;` between arguments. */
export function canonicalFormula(text: string, options: FormulaOptions): string {
  return rewrite(text, options, ';')
}

/** The text shown and edited: names in capitals, the workspace's separator between arguments. */
export function displayFormula(text: string, options: FormulaOptions): string {
  return rewrite(text, options, options.decimalMark === '.' ? options.separator : ';')
}

/** The workspace's options for a decimal mark, the separator the spreadsheets use with it. */
export function formulaOptionsFor(decimalMark: '.' | ','): FormulaOptions {
  return { decimalMark, separator: decimalMark === ',' ? ';' : ',' }
}
