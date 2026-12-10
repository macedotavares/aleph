// The formula picker's prefilter (FX3, docs/plans/fx3-picking-and-pointing.md
// 2.3): an SQL condition over a block's alias by its `type`, `kind` and
// `list_rows`, for the place under the caret, applied in every read of the
// pickers' search (`block-search.ts`), so 40 hits that don't fit never crowd
// out one that does. It keeps every node `fitAs` (`@aleph/shared`'s `fit.ts`)
// fits, and may keep a few more, which `fitAs` then leaves out from the cell:
// a text that holds a date stamp, a `type` number that reads as no number, a
// row that is one link with rows in a list place. `formula-candidates.test.ts`
// holds the two to each other over every kind of node.

import { FORMULA_KIND, type FormulaSlotShape } from '@aleph/shared'

/** A row that may be a number: its `type`, digits with no letter (a number grouped by spaces, or in markup), a web or file link labelled with a digit. */
const numberSql = (b: string) =>
  `(${b}.type = 'number' OR (${b}.type IS NULL AND ${b}.content GLOB '*[0-9]*' AND ${b}.content NOT GLOB '*[A-Za-z]*') ` +
  `OR (${b}.type = 'link' AND ${b}.content GLOB '[[][[]*][[]*[0-9]*]]' AND ${b}.content NOT GLOB '[[][[]id:*'))`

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
  if (slot.takes === 'number') return `(${numberSql(b)} OR ${dateSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  if (slot.shape === 'either') return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)})`
}

/**
 * The search's condition for `slot`: what may fit, and in a test place the
 * nodes with rows too, whose rows the picker reads for numbers.
 */
export function formulaSearchSql(slot: FormulaSlotShape, b: string): string {
  if (slot.shape === 'value' && slot.takes === 'test') return `(${numberSql(b)} OR ${booleanSql(b)} OR ${formulaSql(b)} OR ${listedSql(b)})`
  return formulaFitSql(slot, b)
}
