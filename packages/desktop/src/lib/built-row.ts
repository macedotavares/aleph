// A row whose tag's formula builds its text (backlog #31,
// docs/plans/built-text.md, D11): what its editor holds, and the error its
// last build left. A built row's editor holds what you typed, so a keystroke
// edits that and the formula builds the row from it once the writes pause.
// Any other row holds its text.

import { FORMULA_ERRORS, formulaErrorWords, type Block, type FormulaErrorCode, type FormulaWhy } from '@aleph/shared'

/** What a row's editor holds: a built row's typed text, any other row's text. */
export function editorTextOf(block: Pick<Block, 'content' | 'built'>): string {
  return block.built?.typed ?? block.content
}

/** An error a built row shows after its text: the token, and the words a hover gives. */
export interface BuiltError {
  code: FormulaErrorCode
  words: string
}

/** Each reason's token: one per reason (`FORMULA_ERRORS`). */
const CODES: ReadonlyMap<FormulaWhy, FormulaErrorCode> = new Map(Object.values(FORMULA_ERRORS).map((e) => [e.why, e.code]))

/**
 * Why a built row's last build failed, as the row shows it (D11): the
 * error's token, and words that speak of the row. The reasons the tag's
 * formula itself gives, the same on every row it builds, send you to the
 * formula, which `tag` names; the rest are a formula's words.
 */
export function builtErrorOf(why: FormulaWhy, tag: string): BuiltError {
  const code = CODES.get(why) ?? '#ERROR!'
  return { code, words: builtErrorWords(why, tag) }
}

function builtErrorWords(why: FormulaWhy, tag: string): string {
  switch (why) {
    case 'cycle':
      return 'This node’s text names a node whose text names this one.'
    case 'title':
      return `#${tag}’s formula reads beyond the row it builds. Its formula, under the tag’s Text, says what.`
    case 'parse':
    case 'unknown-name':
    case 'unknown-field':
      return `#${tag}’s formula isn’t finished, or holds a mistake. Its formula, under the tag’s Text, says where.`
    default:
      return formulaErrorWords({ kind: 'error', code: CODES.get(why) ?? '#ERROR!', why })
  }
}
