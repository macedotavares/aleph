// The formula picker's prefilter (FX3, docs/plans/fx3-picking-and-pointing.md
// 2.3): an SQL condition over a block's alias by its `type`, `kind` and
// `list_rows`, for the place under the caret, applied in every read of the
// pickers' search (`block-search.ts`), so 40 hits that don't fit never crowd
// out one that does. It keeps every node `fitAs` (`@aleph/shared`'s `fit.ts`)
// fits, and may keep a few more, which `fitAs` then leaves out from the cell:
// a text that holds a date stamp, a `type` number that reads as no number, a
// row that is one link with rows in a list place. `formula-candidates.test.ts`
// holds the two to each other over every kind of node.
//
// It also names, for a word typed, the few rows that may fit and hold it
// (`formulaFitSourcesSql`): the pickers' search reads those when they are
// rarer than the rows holding the word (FX3 step 5).

import { FORMULA_KIND, type FormulaSlotShape, type Typed } from '@aleph/shared'

/** A row that may be a number: its `type`, digits with no letter (a number grouped by spaces, or in markup), a web or file link labelled with digits and no letter. */
const numberSql = (b: string) =>
  `(${b}.type = 'number' OR (${b}.type IS NULL AND ${b}.content GLOB '*[0-9]*' AND ${b}.content NOT GLOB '*[A-Za-z]*') ` +
  `OR (${b}.type = 'link' AND ${b}.content GLOB '[[][[]*][[]*[0-9]*]]' AND ${b}.content NOT GLOB '[[][[]*][[]*[A-Za-z]*]]' AND ${b}.content NOT GLOB '[[][[]id:*'))`

const dateSql = (b: string) => `${b}.type = 'date'`

/** A row that may be TRUE or FALSE: its text, in any case and markup, or a web or file link's label. */
const booleanSql = (b: string) =>
  `(upper(trim(${b}.content, ' *_/=~+')) IN ('TRUE', 'FALSE') ` +
  `OR (${b}.type = 'link' AND (upper(${b}.content) GLOB '[[][[]*][[]TRUE]]' OR upper(${b}.content) GLOB '[[][[]*][[]FALSE]]') AND ${b}.content NOT GLOB '[[][[]id:*'))`

const formulaSql = (b: string) => `${b}.kind = '${FORMULA_KIND}'`

/** A search node, or a node with rows. */
const listedSql = (b: string) => `(${b}.kind = 'search' OR EXISTS (SELECT 1 FROM list_rows lr WHERE lr.parent_id = ${b}.id AND lr.rows > 0))`

/**
 * What may fit `slot`, over the block `b`: `1` where every node fits (a
 * place that takes any value). A number place takes a node with rows as its
 * sum, an either place takes its rows; a test place takes neither.
 */
export function formulaFitSql(slot: FormulaSlotShape, b: string): string {
  if (slot.shape === 'list') return listedSql(b)
  if (slot.takes === 'any') return '1'
  // ANCESTOR's count: a number or a formula (#1576); its tags come from the tags' own read.
  if (slot.takes === 'level') return `(${numberSql(b)} OR ${formulaSql(b)})`
  if (slot.takes === 'number') return `(${numberSql(b)} OR ${dateSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  if (slot.shape === 'either') return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)})`
}

/**
 * The search's condition for `slot`: what may fit, and in a test place and
 * ANCESTOR's count the nodes with rows too, whose rows the picker reads for
 * numbers.
 */
export function formulaSearchSql(slot: FormulaSlotShape, b: string): string {
  if (slot.shape === 'value' && slot.takes === 'test') return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  if (slot.shape === 'value' && slot.takes === 'level') return `(${numberSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  return formulaFitSql(slot, b)
}

/** The words of a text that reads as a number: digits alone, as a number's text holds no letter (`readNumber`). */
const DIGITS = /^[0-9]+$/

/** The words of a text that reads as TRUE or FALSE. */
const BOOLEAN_WORDS = ['true', 'false']

/** Whether a typed word, or one of its forms, may be a word of a text that fits `slot` by what it reads as: a number, or TRUE or FALSE where a test is taken. */
function heldByFittingText(word: string, variants: readonly string[], slot: FormulaSlotShape): boolean {
  const forms = [word, ...variants]
  if (forms.some((form) => DIGITS.test(form))) return true
  return slot.takes === 'test' && BOOLEAN_WORDS.some((held) => held.startsWith(word) || variants.includes(held))
}

/**
 * Whether the rows that may fit `slot` and hold every word of `typed` can be
 * named by a few indexes (`formulaFitSourcesSql`): never in a place that
 * takes any value, nor where every typed word may be a number's word (or
 * TRUE's or FALSE's).
 */
export function formulaFitNamed(slot: FormulaSlotShape, typed: Typed): boolean {
  if (slot.shape === 'list') return true
  if (slot.takes === 'any') return false
  return typed.words.some((word, k) => !heldByFittingText(word, typed.variants[k] ?? [], slot))
}

/**
 * The rows that may fit `slot` and hold the typed words, where
 * `formulaFitNamed` says they can be named, as a query of rowids over a few
 * indexes.
 *
 * A row fits by what it is (a date, a formula, a search node, a node with
 * rows), read from `idx_blocks_type`, `idx_blocks_kind` and `list_rows`; or
 * by what its text reads as, a number or TRUE or FALSE. Such a text holds no
 * other word, so a typed word with a letter that starts neither TRUE nor
 * FALSE finds such a row only in its other names: the rows with other names
 * (`idx_blocks_aliases`) stand for them. The query may name rows that don't
 * fit or don't hold the words, and names one row more than once: the reader
 * applies the prefilter and the words to each.
 */
export function formulaFitSourcesSql(slot: FormulaSlotShape): string {
  const listed = `SELECT rowid FROM blocks WHERE kind = 'search' UNION ALL SELECT pb.rowid FROM list_rows lr CROSS JOIN blocks pb ON pb.id = lr.parent_id WHERE lr.rows > 0`
  if (slot.shape === 'list') return listed
  const date = slot.takes === 'number' ? `SELECT rowid FROM blocks WHERE type = 'date' UNION ALL ` : ''
  return `${date}SELECT rowid FROM blocks WHERE kind = '${FORMULA_KIND}' UNION ALL ${listed} UNION ALL SELECT rowid FROM blocks WHERE aliases IS NOT NULL`
}
