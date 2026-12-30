// What fits a place in a formula (FX3, docs/plans/fx3-picking-and-pointing.md
// 2.2): one rule for the picker's list and for pointing's click, so the two
// agree. The main process asks it of nodes, the window of functions and words.

import type { FieldSetBy, PrimitiveType } from '../types/block.js'
import type { FormulaCellKind, FormulaFitAs, FormulaFitNode, FormulaSignature, FormulaSlotShape, FormulaTakes, FormulaWordCandidate } from '../types/formula.js'
import { FORMULA_SIGNATURES } from './functions.js'
import { titleRefuses } from './tree.js'

/** The cells a link may bring to a place, by what it takes. */
const LINKS: Readonly<Record<Exclude<FormulaTakes, 'any'>, ReadonlySet<FormulaCellKind>>> = {
  number: new Set(['number', 'date', 'formula']),
  test: new Set(['boolean', 'number', 'formula']),
  level: new Set(['number', 'formula']),
}

/** What the functions give that a place takes, by what it takes. */
const GIVES: Readonly<Record<FormulaTakes, ReadonlySet<FormulaSignature['gives']>>> = {
  number: new Set(['number', 'date', 'value']),
  test: new Set(['boolean', 'number', 'value']),
  any: new Set(['number', 'date', 'boolean', 'text', 'value']),
  level: new Set(['number', 'value']),
}

/**
 * Whether a list may stand in a place: one that takes a list or either, or
 * one value of any kind. There the formula's result is the list (FX6: a
 * formula's start is such a place), or what takes the value runs once per
 * item. A list function and a list word fit the same places (#1747).
 */
const takesAList = (slot: FormulaSlotShape): boolean => slot.shape === 'list' || slot.shape === 'either' || (slot.shape === 'value' && slot.takes === 'any')

/** Whether a place takes one value: a value's, or one that takes either. */
const takesValue = (slot: FormulaSlotShape): boolean => slot.shape === 'value' || slot.shape === 'either'

/**
 * The words, each with the places it fits: the lists (SIBLINGS and ANCESTORS
 * where CHILDREN fits, FX6 D9), then the nodes, then TRUE and FALSE.
 */
const WORDS: ReadonlyArray<{ readonly name: string; readonly fits: (slot: FormulaSlotShape) => boolean }> = [
  { name: 'ABOVE', fits: takesAList },
  { name: 'ANCESTORS', fits: takesAList },
  { name: 'CHILDREN', fits: takesAList },
  { name: 'SIBLINGS', fits: takesAList },
  // The node above stands where a link stands, so it fits every place a node may stand in (#1576).
  { name: 'PARENT', fits: (slot) => slot.shape !== 'field' },
  // The formula's own node, where a node is taken (FX6, D10): `REFS(THIS)`. Its one other use is a field of the row, `THIS[…]`, which `[` opens.
  { name: 'THIS', fits: (slot) => slot.shape === 'node' },
  { name: 'FALSE', fits: (slot) => takesValue(slot) && slot.takes !== 'number' },
  { name: 'TRUE', fits: (slot) => takesValue(slot) && slot.takes !== 'number' },
]

/**
 * The words of a tag's text formula (backlog #31, D2), which reads the row it
 * builds alone: THIS, the row's typed text, where a value is taken; TRUE and
 * FALSE. The lists and PARENT read beyond the row.
 */
const TITLE_WORDS: typeof WORDS = [
  { name: 'THIS', fits: (slot) => takesValue(slot) && slot.takes !== 'number' },
  ...WORDS.filter((w) => w.name === 'FALSE' || w.name === 'TRUE'),
]

/** Whether a link to the node yields what a value place taking `takes` takes. */
function linkFits(node: FormulaFitNode, takes: FormulaTakes): boolean {
  return takes === 'any' || LINKS[takes].has(node.cell)
}

/**
 * How a node fits `slot`: as a link to it, as `SUM(link)`, or not at all.
 * A formula fits every number and test place whatever its value now; a row
 * that is one link fits only where any value is taken, since its node is
 * offered by its own name. A tag fits every list and either place, with its
 * carriers or none. A property read on each node (`field`) fits where a
 * value is taken, by what its type yields, as `[@link]`. Where a node is
 * taken (FX6, D10) every node fits by its link, a tag among them, and no
 * property read; where a property's name is (D11), none.
 */
export function fitAs(node: FormulaFitNode, slot: FormulaSlotShape): FormulaFitAs | null {
  if (slot.shape === 'field' || (slot.shape === 'node' && node.field === true)) return null
  if (slot.shape === 'node') return 'link'
  if (node.tag === true) return tagFit(slot)
  return node.field === true ? fieldFit(node, slot) : rowFit(node, slot)
}

/** A property read on each node, `[@link]`: where a value is taken, by what its type yields (backlog #1556). */
function fieldFit(node: FormulaFitNode, slot: FormulaSlotShape): FormulaFitAs | null {
  return slot.shape !== 'list' && linkFits(node, slot.takes) ? 'field' : null
}

/** A row's node: a link to it, or its sum. */
function rowFit(node: FormulaFitNode, slot: FormulaSlotShape): FormulaFitAs | null {
  const listed = node.rows > 0 || node.search
  if (node.cell === 'link') return slot.takes === 'any' && slot.shape !== 'list' ? 'link' : null
  switch (slot.shape) {
    case 'list':
      return listed ? 'link' : null
    case 'either':
      return linkFits(node, slot.takes) || listed ? 'link' : null
    case 'value':
      if (linkFits(node, slot.takes)) return 'link'
      return slot.takes === 'number' && listed && node.cell !== 'number' ? 'sum' : null
    default:
      // A node's place and a property's name: `fitAs` answers them.
      return null
  }
}

/**
 * What a property yields when a formula reads it on a node (FX4 2.9), as the
 * fit rule reads a cell: a formula's value when a formula sets it, a date when
 * a time Aleph keeps does, else its type's (backlog #1556).
 */
export function fieldCellKind(type: PrimitiveType, setBy: FieldSetBy | null): FormulaCellKind {
  if (setBy === 'formula') return 'formula'
  if (setBy !== null) return 'date'
  return type === 'free' ? 'text' : type
}

/** A tag stands for the nodes that carry it, where a list is taken (FX4 2.13, 2.15), and names the nearest carrier in ANCESTOR's argument (#1576). */
function tagFit(slot: FormulaSlotShape): FormulaFitAs | null {
  return slot.shape === 'value' && slot.takes !== 'level' ? null : 'link'
}

/**
 * Whether a function's result fits `slot`. ANCESTOR stands where a link
 * stands, so it fits every place a node may stand in (#1576), and LET where
 * its calculation would. A function that gives a list (FX6) fits where a
 * list or either is taken, and where one value of any kind is: there the
 * formula's result is the list, or what takes the value runs once per item.
 * Where a node is taken (D10) ANCESTOR alone fits, and where a property's
 * name is (D11), no function.
 */
function functionFits(f: FormulaSignature, slot: FormulaSlotShape): boolean {
  if (slot.shape === 'node' || slot.shape === 'field') return slot.shape === 'node' && f.name === 'ANCESTOR'
  if (f.name === 'ANCESTOR' || f.name === 'LET') return true
  if (f.gives === 'list') return takesAList(slot)
  return slot.shape !== 'list' && GIVES[slot.takes].has(f.gives)
}

/**
 * The functions and words that fit `slot` and start with `word`, case aside:
 * the name the caret stands in first (`whole`, the word with its letters past
 * the caret, backlog #1998), then an exact name, then the functions in
 * alphabetical order, then the words. `THIS` is given where a node is taken
 * alone (FX6, D10). ANCESTOR comes with the functions. `title`: for a tag's
 * text formula, without what it refuses (`titleRefuses`), THIS its row's typed
 * text.
 */
export function wordCandidates(word: string, slot: FormulaSlotShape | null, title = false, whole = word): FormulaWordCandidate[] {
  if (slot === null) return []
  const typed = word.toUpperCase()
  const standing = whole.toUpperCase()
  const functions = FORMULA_SIGNATURES.filter((f) => f.name.startsWith(typed) && functionFits(f, slot) && (!title || !titleRefuses(f.name))).map((f) => f.name)
  const words = (title ? TITLE_WORDS : WORDS).filter((w) => w.name.startsWith(typed) && w.fits(slot)).map((w) => w.name)
  const all: FormulaWordCandidate[] = [
    ...functions.sort().map((name) => ({ kind: 'function' as const, name })),
    ...words.map((name) => ({ kind: 'word' as const, name })),
  ]
  // A stable sort: the name the caret stands in moves first, then the exact name, the rest keep their order.
  const rank = (c: FormulaWordCandidate) => (c.name === standing ? 2 : c.name === typed ? 1 : 0)
  return all.sort((a, b) => rank(b) - rank(a))
}
