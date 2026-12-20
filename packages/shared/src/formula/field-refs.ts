// A formula's references to properties, read from its spelling (backlog
// #1562, docs/plans/formula-field-chips.md D3): what the window draws as one
// chip each. A formula under the caret rarely parses, so the references come
// from the tokens alone, and only in the form a pick writes, every token
// touching the next: `[@` + a property's link + `]`, or an owner + `[` + the
// link + `]`, the owner a list's link or the word THIS, CHILDREN or ABOVE in
// any case. A unit test holds these spans to the parser's for every text that
// parses. More owners (#1576's PARENT and ANCESTOR) join `FieldRefOwner`. A
// property read after any other call, after a name LET binds (FX6, D7) or
// after SIBLINGS or ANCESTORS (D9) is no chip: it draws as text.

import type { FormulaOptions, FormulaWord } from '../types/formula.js'
import { tokenAt, type Token } from './lex.js'
import { present } from '../present'
import { ANCESTOR, FORMULA_WORDS } from './parse.js'

/** Whose property a reference reads: this node's, its children's, the rows above, its parent's, a node above's (#1576), or a list's. */
export type FieldRefOwner = 'this' | 'children' | 'above' | 'parent' | 'ancestor' | 'list'

/** One reference, by its offsets in the text. */
export interface FieldRef {
  /** The owner's first character, or the `[` of `[@`. */
  readonly from: number
  /** Just past the closing `]`. */
  readonly to: number
  readonly of: FieldRefOwner
  /** Whether it reads one node's own property: `[@`, THIS's, or `[@` after an owner (#1576). */
  readonly own: boolean
  /** The list's link, the word or the ANCESTOR call; null for `[@`. */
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
  if (word === 'SIBLINGS' || word === 'ANCESTORS') return null
  return word === 'THIS' ? 'this' : word === 'CHILDREN' ? 'children' : word === 'PARENT' ? 'parent' : 'above'
}

/** The owner whose last token is `tokens[end]`: a link, a word, or an ANCESTOR call, its name touching its `(`; its first token's index with it. */
function ownerAt(tokens: readonly Token[], end: number): { of: FieldRefOwner; first: number } | null {
  const last = tokens[end]
  if (last === undefined) return null
  if (last.t === 'link') return { of: 'list', first: end }
  const of = wordOwner(last)
  if (of !== null) return { of, first: end }
  const open = last.t === ')' ? openingOf(tokens, end) : -1
  const name = tokens[open - 1]
  if (name?.t !== 'ident' || name.name.toUpperCase() !== ANCESTOR || name.to !== tokens[open]?.from) return null
  return { of: 'ancestor', first: open - 1 }
}

/** The `(` the `)` at `close` closes, or -1. */
function openingOf(tokens: readonly Token[], close: number): number {
  let depth = 0
  for (let k = close; k >= 0; k--) {
    const t = tokens[k]?.t
    if (t === ')') depth++
    else if (t === '(' && --depth === 0) return k
  }
  return -1
}

/** The last three tokens when they are `[` or `[@`, a link and `]`. */
function bracketsWithLink(three: readonly Token[]): { open: Token; field: Token; close: Token } | null {
  const [open, field, close] = three
  return close?.t === ']' && field?.t === 'link' && (open?.t === '[@' || open?.t === '[') ? { open, field, close } : null
}

/** The reference the last tokens close, when they make one; those from `run` on touch, in order. */
function refAtEnd(tokens: readonly Token[], run: number): FieldRef | null {
  const n = tokens.length
  const ends = n - 3 < run ? null : bracketsWithLink(tokens.slice(n - 3))
  if (ends === null) return null
  const { open, field, close } = ends
  const before = n - 4 >= run ? tokens[n - 4] : undefined
  const owner = before === undefined ? null : ownerAt(tokens, n - 4)
  // `[@` reads one node's own: THIS's alone, or a single node's after it; CHILDREN and ABOVE name rows. After a call that is no ANCESTOR,
  // or a word that is none of the positional ones (a name LET binds, FX6), none: the property is read on what that gives.
  const own = open.t === '[@'
  const computed = before?.t === ')' || (before?.t === 'ident' && owner === null)
  if (own && !computed && (owner === null || owner.of === 'children' || owner.of === 'above')) {
    return { from: open.from, to: close.to, of: 'this', own, owner: null, open: span(open), field: span(field) }
  }
  if (owner === null || before === undefined) return null
  const from = present(tokens[owner.first]).from
  return { from, to: close.to, of: owner.of, own: own || owner.of === 'this', owner: [from, before.to], open: span(open), field: span(field) }
}

/** The references to properties in `text` from `from` (a row's `bodyFrom`, or 0 for a sentence's body), in order. */
export function formulaFieldRefs(text: string, from: number, options: FormulaOptions): FieldRef[] {
  const refs: FieldRef[] = []
  const tokens: Token[] = []
  // Where the tokens that touch, up to the last, begin.
  let run = 0
  let i = from
  for (;;) {
    const token = tokenAt(text, i, options)
    if (token === null) {
      // Where the lexer reads no token, one character is skipped.
      run = tokens.length
      i++
      continue
    }
    if (token.t === 'end') return refs
    const last = tokens[tokens.length - 1]
    if (tokens.length > run && last !== undefined && last.to !== token.from) run = tokens.length
    tokens.push(token)
    const ref = refAtEnd(tokens, run)
    if (ref !== null) {
      refs.push(ref)
      run = tokens.length
    }
    i = token.to
  }
}
