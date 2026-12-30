// A value's label that follows its node (EA15b part 2, E22,
// docs/plans/ea15-the-budgets.md): a value naming a node stores its label
// empty while the label is the node's name, and every read takes the name
// from the node. A rename then writes the node's row alone.
//
// An empty label already meant this: it is what a value holds before its
// first key, and what the document keeps as `{ ref }` (EA13,
// `document/reader.ts`, which reads a label through `labelIsName`). A label of
// your own, one equal to the node's other name and a Date value's date keep
// their text. A file link's own line is stored empty, as any value's text
// that is its block's (backlog #2012).

import { CODE_KIND, FORMULA_KIND, labelOf, wordsAsText } from '@aleph/shared'
import { flattenOrgLabel } from '@aleph/org'
import { stripOrgLinks } from './org-links.js'

/** The name a value shows for a node: its plain text, a code block's title, a formula's name (`labelOf`). */
export function nodeValueLabel(content: string, kind: string | null): string {
  return labelOf(content, kind, stripOrgLinks)
}

/**
 * Whether `label` is `name` as a file writes a value's label: equal, equal
 * to the name flattened (what the file holds), or equal once both are
 * flattened. A second flattening isn't always the first's: a formula turned
 * back to a plain row is named `=` and Org's escape, which the file's label
 * drops, and read again its `=…=` is markup (#1654). A name that holds a
 * file or a web link follows the same rule (backlog #2012): a holder's line
 * writes the name's words, `Paper paper.pdf` for
 * `Paper [[file:assets/paper.pdf][paper.pdf]]`, and a node its holder writes
 * in full is read back by its whole text, so a pick, a take and a load all
 * store such a label empty.
 */
export function labelIsName(label: string, name: string): boolean {
  const written = flattenOrgLabel(name)
  return label === name || label === written || flattenOrgLabel(label) === written
}

/**
 * Whether a value's stored label follows its node, as the document reads it:
 * empty, or the node's name as the file writes it (`labelIsName`).
 */
export function labelFollows(label: string, content: string | null, kind: string | null): boolean {
  if (label === '') return true
  if (content === null) return false
  return labelIsName(label, nodeValueLabel(content, kind))
}

/** The label a value shows: its own, or its node's name when it follows. */
export function shownLabel(value: string, ref: string | null, content: string | null, kind: string | null): string {
  if (value !== '' || ref === null || content === null) return value
  return nodeValueLabel(content, kind)
}

/**
 * The label a value's line writes: its own as it is, since reading plain
 * text again would take its characters for markup (backlog #1836), or its
 * node's name read as a label reads the node's text. A formula's name is its
 * label as typed already, and stays as it is too (backlog #1849).
 */
export function writtenLabel(value: string, ref: string | null, content: string | null, kind: string | null): string {
  const shown = shownLabel(value, ref, content, kind)
  return value === '' && ref !== null && kind !== FORMULA_KIND ? flattenOrgLabel(shown) : shown
}

/**
 * What a value naming a node showed, as the text of a row that reads as it,
 * the plain node a Delete everywhere leaves (backlog #1850): a label of the
 * value's own, a formula's name and a code block's first line are plain
 * text, written as a row's (`wordsAsText`); the name of any other node is its
 * text with its links as their labels, which is a row's text already.
 */
export function shownAsText(label: string, content: string, kind: string | null): string {
  if (label !== '') return wordsAsText(label)
  const name = nodeValueLabel(content, kind)
  return kind === FORMULA_KIND || kind === CODE_KIND ? wordsAsText(name) : name
}
