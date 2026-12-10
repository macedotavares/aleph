// A function's signature written for the hint above the caret (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.6): `SUM(number; …)`,
// `IF(test; then; [else])`, with the argument the caret is in marked.

import type { FormulaSignature, FormulaSignaturePart } from '../types/formula.js'

/**
 * The parts of `signature` as the hint shows them: its name, `(`, the
 * arguments joined by `separator` and a space, `)`. An optional argument is
 * in brackets; a repeated one is written once, followed by `; …`. The part
 * for argument `arg` (0-based) is current; a repeated argument is current at
 * every index from its own, and an index past the last marks none.
 */
export function signatureParts(signature: FormulaSignature, arg: number, separator: ';' | ','): FormulaSignaturePart[] {
  const parts: FormulaSignaturePart[] = [{ text: signature.name }, { text: '(' }]
  signature.args.forEach((a, i) => {
    if (i > 0) parts.push({ text: `${separator} ` })
    const current = arg === i || (a.repeat === true && arg > i)
    const text = a.optional === true ? `[${a.name}]` : a.name
    parts.push(current ? { text, arg: true, current: true } : { text, arg: true })
    if (a.repeat === true) parts.push({ text: `${separator} …` })
  })
  parts.push({ text: ')' })
  return parts
}
