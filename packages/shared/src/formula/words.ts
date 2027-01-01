// The words an error shows in place of a value (FX2, docs/plans/fx2-formula-rows.md
// §2.7), written to docs/voice-and-words.md. They live here so the main
// process, the window and the snapshot (which carries them to the phone) say
// the same. The token shows first (`#NAME?`), then the words.

import type { FormulaNode, FormulaWhy, FormulaWord, ParsedFormula, TitleRead } from '../types/formula.js'
import { ZWSP } from '../org-code.js'
import { systemVariable } from '../system-variables.js'
import type { FieldSetBy } from '../types/block.js'
import type { ErrorValue } from './values.js'
import { firstNodeOf, titleReadProblem } from './tree.js'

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
  /** `no-ancestor`: the count of the first PARENT or ANCESTOR(n) in the formula, 1 for PARENT; null when it is worked out (#1576). */
  readonly levels?: number | null
  /** `untagged`: the label of the first ANCESTOR(tag)'s tag (#1576). */
  readonly tag?: string
  /** `title`: what a tag's text formula reads beyond its row (`titleReadProblem`, backlog #31); none for its formula row, which has no value of its own. */
  readonly titleRead?: TitleRead
  /** `not-shared`: the one other member of the shared node; none where it has more. */
  readonly sharer?: string
}

/** The longest stretch of the formula's text a parse error quotes. */
const REST_LENGTH = 12

const FIXED: Readonly<Record<Exclude<FormulaWhy, 'parse' | 'unknown-name' | 'unknown-field' | 'no-ancestor' | 'untagged' | 'title' | 'not-shared'>, string>> = {
  arguments: 'A function here is given too many or too few values.',
  'not-a-number': 'A value here isn’t a number. Link a node that holds one.',
  'list-as-value': 'A list is here where one value goes. SUM(…) adds it up, and COUNT(…) counts it.',
  'wrong-type': 'A value here can’t be used this way, such as a date multiplied.',
  'not-a-block': 'A web or file link holds no value.',
  trashed: 'A node this formula links to is in the Trash. Bring it back, or link another.',
  cycle: 'This formula reads its own value, through the formulas it links.',
  'division-by-zero': 'This formula divides by zero.',
  'out-of-range': 'The result is too large to hold, or isn’t a number.',
  'lists-differ': 'Two lists here differ in length. Give them the same number of items.',
  'field-gone': 'A property this formula reads is in the Trash. Bring it back, or link another.',
  'per-node': 'A property’s formula here works out a value for each node, so it has none of its own.',
  'not-a-level': 'ANCESTOR takes a whole number of levels, 1 or more: 1 is the parent.',
  'bad-count': 'A count or position here is too low. Counts start at 0 and positions at 1.',
  'not-found': 'The text this looks for isn’t in the text it searches. IFERROR(…) gives a fallback.',
  'no-match': 'The pattern matches nothing in the text. IFERROR(…) gives a fallback.',
  'bad-pattern': 'This pattern or its flags aren’t valid. Patterns are JavaScript’s, and the flags are g and i.',
  'bad-format': 'TEXT doesn’t know this format. Try 0.00, #,##0 or yyyy-mm-dd.',
  'not-a-node': 'A node goes here: a link, THIS, PARENT or ANCESTOR(…).',
  'not-nodes': 'A property is read on nodes. This list holds plain values.',
  'bad-order': 'A sort order is 1, smallest first, or -1, largest first.',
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
  LEN: 'Counts the characters in a text',
  LEFT: 'Gives the first characters of a text',
  RIGHT: 'Gives the last characters of a text',
  MID: 'Gives characters from the middle of a text',
  UPPER: 'Writes a text in capitals',
  LOWER: 'Writes a text in small letters',
  PROPER: 'Starts each word of a text with a capital',
  TRIM: 'Removes extra spaces from a text',
  CONCAT: 'Joins texts and lists into one text',
  TEXTJOIN: 'Joins texts and lists into one text, with a separator between them',
  FIND: 'Gives where a text starts inside another, with case counting',
  SEARCH: 'Gives where a text starts inside another, with case ignored and wildcards',
  SUBSTITUTE: 'Replaces some text inside another',
  REPLACE: 'Replaces characters of a text, by their position',
  EXACT: 'Gives TRUE when two texts match, case included',
  REPT: 'Repeats a text a number of times',
  TEXT: 'Writes a number or a date in a format you choose',
  VALUE: 'Reads a text as a number or a date',
  REGEX: 'Finds, extracts or replaces text by a pattern',
  REGEXALL: 'Lists every match of a pattern in a text',
  TEXTSPLIT: 'Cuts a text into a list at each separator',
  TEXTBEFORE: 'Gives the part of a text before a delimiter',
  TEXTAFTER: 'Gives the part of a text after a delimiter',
  FILTER: 'Keeps the items of a list that pass a test',
  SORT: 'Sorts a list, smallest first or largest first',
  SORTBY: 'Sorts a list by the values of another list',
  UNIQUE: 'Gives each item of a list once',
  REFS: 'Lists the nodes that link to a node, or name it in a property',
  LINKS: 'Lists the nodes a node links to',
  PLACES: 'Lists the nodes a node is placed under',
  DESCENDANTS: 'Lists every node under a node, at any depth',
  DAYOF: 'Gives the Calendar day a node sits in',
  LET: 'Names a value, so a formula can use it more than once',
  ANCESTOR: 'Finds a node above this formula, by a count of levels or a tag',
}

/** What each word the picker offers stands for (FX3 2.13); `THIS`, where a node is taken (FX6, D10). */
export const FORMULA_WORD_WORDS: Readonly<Record<FormulaWord | 'TRUE' | 'FALSE', string>> = {
  THIS: 'This formula’s node',
  CHILDREN: 'This formula’s children',
  ABOVE: 'The siblings above this formula',
  PARENT: 'This formula’s parent',
  SIBLINGS: 'The nodes beside this formula',
  ANCESTORS: 'Every node above this formula, nearest first',
  TRUE: 'The value true',
  FALSE: 'The value false',
}

/** What THIS stands for in a tag's text formula (backlog #31, D1): the text typed in the row it builds. */
export const FORMULA_TITLE_THIS_WORDS = 'The text typed in the row'

/** What a tag's text formula reads as THIS while no row has the tag, for what it builds while edited (backlog #1748). */
export const BUILT_TEXT_STAND_IN = 'Typed text'

/** The few words an error says, for why it is and what it names. */
export function formulaErrorWords(error: ErrorValue, detail: ErrorDetail = {}): string {
  const why = error.why
  if (why === 'parse') return parseWords(detail)
  if (why === 'unknown-name') {
    return `${detail.word === undefined ? 'A word here' : detail.word.toUpperCase()} isn’t a function or a word formulas know.`
  }
  if (why === 'no-ancestor' || why === 'untagged') return ancestorMissingWords(why, detail)
  if (why === 'title') return titleWords(detail.titleRead)
  if (why === 'not-shared') return `This formula reads a node ${detail.sharer ?? 'another member'} hasn’t shared.`
  if (why === 'unknown-field') {
    const name = detail.fieldName === undefined || detail.fieldName === '' ? 'A name in brackets' : `“${detail.fieldName}”`
    return `${name} isn’t linked to a property. Type it again and pick it from the list.`
  }
  return FIXED[why]
}

/**
 * Why PARENT or ANCESTOR found no node (#1576): an error's words, and the
 * property picker's empty list after `PARENT[` with no parent.
 */
export function ancestorMissingWords(why: 'no-ancestor' | 'untagged', detail: ErrorDetail = {}): string {
  if (why === 'untagged') {
    const tag = detail.tag === undefined ? 'the tag' : `#${detail.tag}`
    return `No node above this one carries ${tag}. Tag one, or move this node under one.`
  }
  if (detail.levels === 1) return 'This node has no parent. Move it under another node.'
  if (detail.levels === undefined || detail.levels === null) return 'Fewer levels are above this node than ANCESTOR counts. Use a smaller count.'
  return `Fewer than ${detail.levels} levels are above this node. Use a smaller count.`
}

/**
 * A tag's text formula's words (backlog #31, D1, D2): what it reads beyond
 * the row it builds, and what to do; with nothing refused, that its formula
 * row has no value of its own, as a property's formula row says.
 */
function titleWords(read: TitleRead | undefined): string {
  if (read === undefined) return 'A tag’s text formula builds each row’s text, so it has no value of its own.'
  return `A tag’s text formula reads only the row it builds, and ${titleReadName(read)} reads beyond it. Take it out.`
}

/** A tag's text formula's read of a property set by something (backlog #31, D2), named as its Set by names it. */
export function titleSetByRead(by: FieldSetBy): TitleRead {
  return { kind: 'set-by', by: by === 'formula' ? 'a formula' : `“${systemVariable(by)?.label ?? by}”` }
}

/** A refused read as the words name it. */
function titleReadName(read: TitleRead): string {
  switch (read.kind) {
    case 'word':
      return read.word
    case 'function':
      return `${read.name}(…)`
    case 'link':
      return 'a link to another node'
    case 'property':
      return 'another node’s property'
    case 'set-by':
      return `a property set by ${read.by}`
  }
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

const nameOf = (node: FormulaNode): string | undefined => (node.kind === 'name' ? node.name : undefined)

/** A node above by a count: PARENT's 1, and SIBLINGS', which reads the parent's rows; ANCESTOR's literal count, or null for one worked out; undefined for any other node. */
function levelsOf(node: FormulaNode): number | null | undefined {
  if (node.kind === 'word' && (node.word === 'PARENT' || node.word === 'SIBLINGS')) return 1
  if (node.kind !== 'ancestor' || node.args[0]?.kind === 'link') return undefined
  const arg = node.args[0]
  return arg?.kind === 'number' ? arg.value : null
}

/** The tag of an ANCESTOR by a tag, by its link's label. */
const tagOf = (node: FormulaNode): string | undefined => (node.kind === 'ancestor' && node.args[0]?.kind === 'link' ? node.args[0].link.label : undefined)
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
  const word = firstNodeOf(parsed.body, nameOf)
  const fieldName = firstNodeOf(parsed.body, fieldNameOf)
  const levels = firstNodeOf(parsed.body, levelsOf)
  const tag = firstNodeOf(parsed.body, tagOf)
  // A tag's text formula's words name what it reads beyond its row (backlog #31); any other formula's error never reads it.
  const titleRead = titleReadProblem(parsed.body)
  return {
    ...(word === undefined ? {} : { word }),
    ...(fieldName === undefined ? {} : { fieldName }),
    ...(levels === undefined ? {} : { levels }),
    ...(tag === undefined ? {} : { tag }),
    ...(titleRead === null ? {} : { titleRead }),
  }
}
