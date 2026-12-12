// The words an error shows in place of a value (FX2, docs/plans/fx2-formula-rows.md
// §2.7), written to docs/voice-and-words.md. They live here so the main
// process, the window and the snapshot (which carries them to the phone) say
// the same. The token shows first (`#NAME?`), then the words.

import type { FormulaNode, FormulaWhy, FormulaWord, ParsedFormula } from '../types/formula.js'
import { ZWSP } from '../org-code.js'
import type { ErrorValue } from './values.js'

/** What the words of some errors name: the unknown word, the text where parsing stopped. */
export interface ErrorDetail {
  /** `unknown-name`: the word that is no function. */
  readonly word?: string
  /** `parse`: the formula holds nothing after its `=`. */
  readonly nothing?: true
  /** `parse`: the text holds no `=`. */
  readonly noEquals?: true
  /** `parse`: the text from where parsing stopped. */
  readonly rest?: string
  /** `parse`: the formula's last characters, where it ends before it is finished (`SUM(`, `[@`; backlog #1575). */
  readonly unfinished?: string
  /** `parse`: the bare word a `[` follows, typed with no link (backlog #1563). */
  readonly unlinked?: string
  /** `unknown-field`: the first name typed in a field's brackets with no link (FX4). */
  readonly fieldName?: string
}

/** The longest stretch of the formula's text a parse error quotes. */
const REST_LENGTH = 12

const FIXED: Readonly<Record<Exclude<FormulaWhy, 'parse' | 'unknown-name' | 'unknown-field'>, string>> = {
  arguments: 'A function here is given too many or too few values.',
  'not-a-number': 'A value here isn’t a number. Link a node that holds one.',
  'list-as-value': 'A link here stands for its children. SUM(…) adds them up.',
  'wrong-type': 'A value here can’t be used this way, such as a date multiplied.',
  'not-a-block': 'A web or file link holds no value.',
  trashed: 'A node this formula links to is in the Trash. Bring it back, or link another.',
  cycle: 'This formula reads its own value, through the formulas it links.',
  'division-by-zero': 'This formula divides by zero.',
  'out-of-range': 'The result is too large to hold, or isn’t a number.',
  'lists-differ': 'SUMIF’s two lists differ in length.',
  'field-gone': 'A property this formula reads is in the Trash. Bring it back, or link another.',
  'per-node': 'A property’s formula here works out a value for each node, so it has none of its own.',
}

/**
 * What each function does, one phrase each, shown under its name in the
 * formula picker (FX3, docs/plans/fx3-picking-and-pointing.md 2.13).
 */
export const FORMULA_FUNCTION_WORDS: Readonly<Record<string, string>> = {
  SUM: 'Adds up numbers and lists',
  AVERAGE: 'Averages numbers and lists',
  MIN: 'Finds the smallest number, or the earliest date',
  MAX: 'Finds the largest number, or the latest date',
  COUNT: 'Counts the numbers and dates',
  COUNTA: 'Counts the values that aren’t empty',
  ROUND: 'Rounds a number to the number of digits you choose',
  ABS: 'Gives a number without its sign',
  IF: 'Gives one value when a test holds, another when it fails',
  AND: 'Gives TRUE when every test holds',
  OR: 'Gives TRUE when any test holds',
  NOT: 'Gives the opposite of a test',
  IFERROR: 'Gives a fallback when a value is an error',
  SUMIF: 'Adds up the nodes in a list that meet a criterion',
  COUNTIF: 'Counts the nodes in a list that meet a criterion',
  TODAY: 'Gives today’s date',
}

/**
 * What each word the picker offers stands for (FX3 2.13). `THIS` is left
 * out: its one use is a field of the row, which FX4 builds.
 */
export const FORMULA_WORD_WORDS: Readonly<Record<Exclude<FormulaWord, 'THIS'> | 'TRUE' | 'FALSE', string>> = {
  CHILDREN: 'This formula’s children',
  ABOVE: 'The siblings above this formula',
  TRUE: 'The value true',
  FALSE: 'The value false',
}

/** The few words an error says, for why it is and what it names. */
export function formulaErrorWords(error: ErrorValue, detail: ErrorDetail = {}): string {
  const why = error.why
  if (why === 'parse') return parseWords(detail)
  if (why === 'unknown-name') {
    return `${detail.word === undefined ? 'A word here' : detail.word.toUpperCase()} isn’t a function or a word formulas know.`
  }
  if (why === 'unknown-field') {
    const name = detail.fieldName === undefined || detail.fieldName === '' ? 'A name in brackets' : `“${detail.fieldName}”`
    return `${name} isn’t linked to a property. Type it again and pick it from the list.`
  }
  return FIXED[why]
}

function parseWords(detail: ErrorDetail): string {
  if (detail.noEquals === true) return 'Type = before the formula.'
  if (detail.nothing === true) return 'Type a formula after the = sign.'
  if (detail.unlinked !== undefined) return `“${detail.unlinked}” isn’t linked to a node or a tag. Type @ and pick it from the list.`
  if (detail.unfinished !== undefined) return `This formula stops after “${detail.unfinished}”. Finish it there.`
  if (detail.rest === undefined) return 'This formula can’t be read.'
  return `This formula can’t be read from “${detail.rest}”.`
}

/** The text from `at`, 12 characters at most, then … when more follows; no zero-width spaces. */
function restOf(text: string, at: number): string {
  const rest = text.slice(at).split(ZWSP).join('').trim()
  const chars = Array.from(rest)
  return chars.length > REST_LENGTH ? `${chars.slice(0, REST_LENGTH).join('')}…` : rest
}

/** The text from `from` to the end, its last 12 characters at most, … before them when more comes first; no zero-width spaces. */
function tailOf(text: string, from: number): string {
  const chars = Array.from(text.slice(from).split(ZWSP).join('').trim())
  return chars.length > REST_LENGTH ? `…${chars.slice(-REST_LENGTH).join('')}` : chars.join('')
}

/** The first node of a tree that `pick` names, in reading order; undefined when none does. */
function firstOf(node: FormulaNode, pick: (node: FormulaNode) => string | undefined): string | undefined {
  const own = pick(node)
  if (own !== undefined) return own
  switch (node.kind) {
    case 'call':
      for (const arg of node.args) {
        const found = firstOf(arg, pick)
        if (found !== undefined) return found
      }
      return undefined
    case 'unary':
    case 'percent':
      return firstOf(node.arg, pick)
    case 'binary':
      return firstOf(node.left, pick) ?? firstOf(node.right, pick)
    case 'field':
    case 'field-name':
      return firstOf(node.of, pick)
    default:
      return undefined
  }
}

const nameOf = (node: FormulaNode): string | undefined => (node.kind === 'name' ? node.name : undefined)
const fieldNameOf = (node: FormulaNode): string | undefined => (node.kind === 'field-name' ? node.name : undefined)

/**
 * What an error's words name, read from the row's text and its parse: the
 * first unknown word, the first name in a field's brackets, where parsing
 * stopped. `parsed` is null when the text holds no `=`.
 */
export function errorDetail(text: string, parsed: ParsedFormula | null): ErrorDetail {
  if (parsed === null) return { noEquals: true }
  if (parsed.body === null) {
    if (text.slice(parsed.bodyFrom).split(ZWSP).join('').trim() === '') return { nothing: true }
    if (parsed.error === null) return {}
    const unlinked = parsed.error.unlinked
    if (unlinked !== undefined) return { unlinked }
    const rest = restOf(text, parsed.error.at)
    // Stopped at its end: half typed, so its words name where it stops.
    return rest === '' ? { unfinished: tailOf(text, parsed.bodyFrom) } : { rest }
  }
  const word = firstOf(parsed.body, nameOf)
  const fieldName = firstOf(parsed.body, fieldNameOf)
  return { ...(word === undefined ? {} : { word }), ...(fieldName === undefined ? {} : { fieldName }) }
}
