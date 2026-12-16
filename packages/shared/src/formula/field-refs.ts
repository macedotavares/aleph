// A formula's references to properties, read from its spelling (backlog
// #1562, docs/plans/formula-field-chips.md D3): what the window draws as one
// chip each. A formula under the caret rarely parses, so the references come
// from the tokens alone, and only in the form a pick writes, every token
// touching the next: `[@` + a property's link + `]`, or an owner + `[` + the
// link + `]`, the owner a list's link or the word THIS, CHILDREN or ABOVE in
// any case. A unit test holds these spans to the parser's for every text that
// parses. More owners (#1576's PARENT and ANCESTOR) join `FieldRefOwner`.

import type { FormulaOptions, FormulaWord } from '../types/formula.js'
import { tokenAt, type Token } from './lex.js'
import { FORMULA_WORDS } from './parse.js'

/** Whose property a reference reads: this node's, its children's, the rows above, or a list's. */
export type FieldRefOwner = 'this' | 'children' | 'above' | 'list'

/** One reference, by its offsets in the text. */
export interface FieldRef {
  /** The owner's first character, or the `[` of `[@`. */
  readonly from: number
  /** Just past the closing `]`. */
  readonly to: number
  readonly of: FieldRefOwner
  /** The list's link or the word; null for `[@`. */
  readonly owner: readonly [number, number] | null
  /** `[@`, or the `[` after an owner. */
  readonly open: readonly [number, number]
  /** The property's link. */
  readonly field: readonly [number, number]
}

const span = (t: Token): readonly [number, number] => [t.from, t.to]

/** The owner a word names, or null for a word that names none. */
function wordOwner(t: Token): FieldRefOwner | null {
  if (t.t !== 'ident') return null
  const word = t.name.toUpperCase()
  if (!FORMULA_WORDS.has(word as FormulaWord)) return null
  return word === 'THIS' ? 'this' : word === 'CHILDREN' ? 'children' : 'above'
}

/** The reference `run`'s last tokens close, when they make one; `run` holds tokens that touch, in order. */
function refAtEnd(run: readonly Token[]): FieldRef | null {
  const n = run.length
  const close = run[n - 1]
  const field = run[n - 2]
  const open = run[n - 3]
  if (close?.t !== ']' || field?.t !== 'link' || open === undefined) return null
  if (open.t === '[@') return { from: open.from, to: close.to, of: 'this', owner: null, open: span(open), field: span(field) }
  const owner = run[n - 4]
  if (open.t !== '[' || owner === undefined) return null
  const of = owner.t === 'link' ? 'list' : wordOwner(owner)
  if (of === null) return null
  return { from: owner.from, to: close.to, of, owner: span(owner), open: span(open), field: span(field) }
}

/** The references to properties in `text` from `from` (a row's `bodyFrom`, or 0 for a sentence's body), in order. */
export function formulaFieldRefs(text: string, from: number, options: FormulaOptions): FieldRef[] {
  const refs: FieldRef[] = []
  const run: Token[] = []
  let i = from
  for (;;) {
    const token = tokenAt(text, i, options)
    if (token === null) {
      // Where the lexer reads no token, one character is skipped.
      run.length = 0
      i++
      continue
    }
    if (token.t === 'end') return refs
    const last = run[run.length - 1]
    if (last !== undefined && last.to !== token.from) run.length = 0
    run.push(token)
    const ref = refAtEnd(run)
    if (ref !== null) {
      refs.push(ref)
      run.length = 0
    }
    i = token.to
  }
}
