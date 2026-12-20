// A function's signature written for the hint above the caret (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.6): `SUM(number; …)`,
// `IF(test; then; [else])`, with the argument the caret is in marked.

import type { FormulaSignature, FormulaSignaturePart } from '../types/formula.js'
import { argumentAt } from './functions.js'

/**
 * The parts of `signature` as the hint shows them: its name, `(`, the
 * arguments joined by `separator` and a space, `)`. An optional argument is
 * in brackets; a repeated one is written once, followed by `; …`, and
 * repeated ones side by side are followed by one (`SORTBY(list; by; [order];
 * …)`, FX6). The part for argument `arg` (0-based) is current, as `argumentAt`
 * places it: a repeated argument at every index from its own, in its turn,
 * and an index past the last marks none.
 */
export function signatureParts(signature: FormulaSignature, arg: number, separator: ';' | ','): FormulaSignaturePart[] {
  const parts: FormulaSignaturePart[] = [{ text: signature.name }, { text: '(' }]
  const at = argumentAt(signature, arg)
  signature.args.forEach((a, i) => {
    if (i > 0) parts.push({ text: `${separator} ` })
    const text = a.optional === true ? `[${a.name}]` : a.name
    parts.push(at === i ? { text, arg: true, current: true } : { text, arg: true })
    if (a.repeat === true && signature.args[i + 1]?.repeat !== true) parts.push({ text: `${separator} …` })
  })
  parts.push({ text: ')' })
  return parts
}
