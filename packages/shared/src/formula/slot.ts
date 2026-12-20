// The place under a caret in a formula being typed (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.1): what it takes, the word typed
// so far, and the call around it. The picker, the signature hint and
// pointing read it. A formula being typed rarely parses, so this walks the
// tokens before the caret with a stack of open calls and groups.

import type { FormulaAncestorBy, FormulaCaret, FormulaOptions, FormulaSlotShape, FormulaWord } from '../types/formula.js'
import { argumentAt, FORMULA_SIGNATURE_OF } from './functions.js'
import { FormulaSyntaxError, lexFormula, tokenAt, type Token } from './lex.js'
import { ANCESTOR, LET, LIST_WORDS, splitFormula } from './parse.js'

type Frame =
  /** `place`: what the call stands in; `tokens`: its arguments' tokens while it holds no group, a call or brackets (ANCESTOR's owner, #1576). */
  | {
      readonly kind: 'call'
      readonly name: string
      readonly from: number
      readonly open: number
      arg: number
      readonly place: FormulaSlotShape | null
      tokens: Token[] | null
    }
  | { readonly kind: 'group' }
  /**
   * A field's brackets, `ABOVE[…]` or `[@…]`: no place inside them until the
   * `]`. Whose properties they read, null after anything but a link, a
   * positional word or a call that owns some; whether a link is in them; the
   * name typed (FX4 2.15).
   * A `[` typed where a value is due opens THIS's, as `[@` does (backlog
   * #1556): the pick writes the `@`. Where a property's name is due (FX6,
   * D11), and after a list worked out as the formula runs (D7), it opens
   * every property.
   */
  | { readonly kind: 'field'; readonly of: FieldOf | null; readonly own: boolean; linked: boolean; word: string }

type FieldOf = NonNullable<FormulaCaret['field']>['of']

const WORD_OF: Readonly<Record<string, FieldOf>> = { THIS: 'this', CHILDREN: 'children', ABOVE: 'above', PARENT: 'parent' }

/**
 * The owner of brackets whose nodes aren't known while the formula is typed:
 * those after a list worked out as it runs (FX6, D7), and those that name a
 * property alone (D11). A `[` lists every property, `all`; a `[@` asks for
 * one node's own, which a list and a name don't have, so it opens none.
 */
function everyProperty(open: Token): FieldOf | null {
  return open.t === '[' ? 'all' : null
}

/**
 * Whose properties the brackets after a word read. SIBLINGS and ANCESTORS
 * (FX6, D9) name a list worked out as the formula runs, as a call that gives
 * one does. Null for a word that owns none, a name LET binds among them.
 */
function wordOwner(name: string, open: Token): FieldOf | null {
  const word = name.toUpperCase()
  return WORD_OF[word] ?? (LIST_WORDS.has(word as FormulaWord) ? everyProperty(open) : null)
}

/** A link as the owner of a field's brackets; its own type, so the key isn't read as a string's. */
function linkOwner(id: string): { readonly link: string } {
  return { link: id }
}

/** An ANCESTOR call's argument as its tokens give it: one whole count of 1 or more, or one link; null for anything else. */
function ancestorBy(tokens: readonly Token[] | null): FormulaAncestorBy | null {
  const only = tokens?.length === 1 ? tokens[0] : undefined
  if (only?.t === 'num' && Number.isInteger(only.value) && only.value >= 1) return { levels: only.value }
  return only?.t === 'link' ? { tag: only.link.id } : null
}

/** What comes right before a place where an operand is due. */
type After = 'start' | 'arithmetic' | 'join' | 'argument' | 'group'

const ARITHMETIC = new Set(['+', '-', '*', '/', '^'])
const BINARY = new Set([...ARITHMETIC, '&', '=', '<>', '<', '>', '<=', '>='])
const NONE: FormulaCaret = { slot: null, word: null, call: null, field: null }
const ANY: FormulaSlotShape = { shape: 'value', takes: 'any' }

class Walk {
  readonly frames: Frame[] = []
  /** Whether an operand is due; an operator is due otherwise. */
  private operand = true
  private after: After = 'start'
  /** The tokens stop making a formula here: no place from now on. */
  private broken = false
  /** The place the last operand stood in. */
  private place: FormulaSlotShape | null = null
  /** The call the last `)` closed, with the place it stood in, and what an ANCESTOR's argument names; null for a group's `)` and a field's `]`. */
  private closed: { readonly name: string; readonly by: FormulaAncestorBy | null; readonly place: FormulaSlotShape | null } | null = null

  /** Walks `tokens`, the last `end` token left out. */
  run(tokens: readonly Token[]): void {
    tokens.forEach((token, i) => {
      if (token.t !== 'end') this.step(token, tokens[i - 1], tokens[i + 1])
    })
  }

  private top(): Frame | undefined {
    return this.frames[this.frames.length - 1]
  }

  private step(token: Token, before: Token | undefined, next: Token | undefined): void {
    const top = this.top()
    if (top?.kind === 'field') {
      if (token.t === ']') this.close()
      else if (token.t === 'field-name') top.word = token.name
      else top.linked = true
      return
    }
    if (top?.kind === 'call' && top.tokens !== null && token.t !== ')') top.tokens.push(token)
    switch (token.t) {
      case 'ident':
        if (next?.t !== '(') this.value()
        return
      case '(':
        this.open(token, before)
        return
      case ')':
        this.close()
        return
      case 'sep':
        this.separate()
        return
      case 'op':
        this.operator(token.op)
        return
      case '[':
      case '[@':
        this.openField(token, before)
        return
      case ']':
        this.broken = true
        return
      default:
        this.value()
    }
  }

  private value(): void {
    this.place = this.slot()
    if (!this.operand) this.broken = true
    this.operand = false
  }

  /**
   * A field's brackets opened: whose properties they read and whether one
   * node's own (#1576). `[@` or `[` where a value is due opens THIS's; after
   * a link, a word or ANCESTOR(…), that owner's, its own after `[@` or where
   * the owner stands for one value (the pick then writes the `@`). Where a
   * function takes a property's name (FX6, D11: `REFS(x; [`), a `[` opens
   * every property, `all`, which no node owns, so no pick writes an `@`
   * there; a `[@` is THIS's value, which is no name, so it opens none. After
   * a list worked out as the formula runs (D7: a call that gives one,
   * SIBLINGS, ANCESTORS), whose nodes aren't known while it is typed, a `[`
   * opens every property too, read across the list; a `[@` there is
   * `#VALUE!`, so it opens none.
   */
  private openField(open: Token, before: Token | undefined): void {
    const { owner, place } = this.fieldOwner(open, before)
    const many = owner === 'children' || owner === 'above'
    const of = open.t === '[@' && many ? null : owner
    const own = of === 'this' || (of !== 'all' && !many && (open.t === '[@' || place?.shape === 'value'))
    this.frames.push({ kind: 'field', of, own, linked: false, word: '' })
  }

  /** Whose properties the brackets opening here read, by what comes before them, and the place that owner stood in. */
  private fieldOwner(open: Token, before: Token | undefined): { readonly owner: FieldOf | null; readonly place: FormulaSlotShape | null } {
    const place = this.place
    if (this.operand && !this.broken) {
      if (this.slot()?.shape !== 'field') return { owner: 'this', place }
      return { owner: everyProperty(open), place }
    }
    if (before?.t === 'link') return { owner: linkOwner(before.link.id), place }
    if (before?.t === 'ident') return { owner: wordOwner(before.name, open), place }
    if (before?.t !== ')' || this.closed === null) return { owner: null, place }
    const call = this.closed
    if (call.name === ANCESTOR) return { owner: { ancestor: call.by }, place: call.place }
    // Any other call: one that gives a list is read across it; one that gives a value owns no property to list.
    return { owner: FORMULA_SIGNATURE_OF.get(call.name)?.gives === 'list' ? everyProperty(open) : null, place: call.place }
  }

  private open(token: Token, before: Token | undefined): void {
    const place = this.slot()
    if (!this.operand) this.broken = true
    const top = this.top()
    if (top?.kind === 'call') top.tokens = null
    if (before?.t === 'ident') {
      this.frames.push({ kind: 'call', name: before.name.toUpperCase(), from: before.from, open: token.from, arg: 0, place, tokens: [] })
      this.after = 'argument'
    } else {
      this.frames.push({ kind: 'group' })
      this.after = 'group'
    }
    this.operand = true
  }

  private close(): void {
    const frame = this.frames.pop()
    if (frame === undefined) this.broken = true
    this.closed = frame?.kind === 'call' ? { name: frame.name, by: frame.name === ANCESTOR ? ancestorBy(frame.tokens) : null, place: frame.place } : null
    this.operand = false
  }

  private separate(): void {
    const top = this.top()
    if (top?.kind !== 'call') {
      this.broken = true
      return
    }
    top.arg++
    this.operand = true
    this.after = 'argument'
  }

  private operator(op: string): void {
    if (op === '%') {
      if (this.operand) this.broken = true
      return
    }
    if (!this.operand && BINARY.has(op)) {
      this.operand = true
      this.after = ARITHMETIC.has(op) ? 'arithmetic' : 'join'
    } else if (this.operand && (op === '+' || op === '-')) {
      this.after = 'arithmetic'
    } else {
      this.broken = true
    }
  }

  /** What the place the walk ends at takes; null where no operand is due. */
  slot(): FormulaSlotShape | null {
    const top = this.top()
    if (this.broken || !this.operand || top?.kind === 'field') return null
    if (this.after === 'arithmetic') return { shape: 'value', takes: 'number' }
    if (this.after !== 'argument' || top?.kind !== 'call') return ANY
    const f = FORMULA_SIGNATURE_OF.get(top.name)
    if (f === undefined) return ANY
    // LET's first argument is a name, typed by hand: no place, so nothing is offered for it (FX6, D8).
    if (top.name === LET && top.arg === 0) return null
    const arg = f.args[argumentAt(f, top.arg)]
    return arg === undefined ? null : { shape: arg.slot, takes: arg.takes }
  }

  /** The field's brackets the walk ends in, when they hold no link yet and read a node's properties, or name one of them all. */
  field(): FormulaCaret['field'] {
    const top = this.top()
    if (this.broken || top?.kind !== 'field' || top.linked || top.of === null) return null
    return { of: top.of, word: top.word, own: top.own }
  }

  /** The innermost open call whose name is a function's. */
  call(): FormulaCaret['call'] {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const frame = this.frames[i]
      if (frame?.kind === 'call' && FORMULA_SIGNATURE_OF.has(frame.name)) {
        return { name: frame.name, from: frame.from, open: frame.open, arg: frame.arg }
      }
    }
    return null
  }
}

/** The tokens from `from` to `to`, or where they stop lexing. */
function tokensUpTo(text: string, from: number, to: number, options: FormulaOptions): { tokens: Token[]; stopped: boolean } {
  try {
    return { tokens: lexFormula(text.slice(0, to), from, options), stopped: false }
  } catch (e) {
    if (!(e instanceof FormulaSyntaxError)) throw e
    return { tokens: lexFormula(text.slice(0, e.at), from, options), stopped: true }
  }
}

/** Where the word the caret ends finishes: past the caret when its letters go on there. */
function wordEnd(text: string, caret: number, options: FormulaOptions): number {
  const next = tokenAt(text, caret, options)
  return next?.t === 'ident' && next.from === caret ? next.to : caret
}

/** Whether the first token after the caret, past the rest of the word it is in, is a binary operator. */
function operatorFollows(text: string, caret: number, options: FormulaOptions): boolean {
  let next = tokenAt(text, caret, options)
  if (next?.t === 'ident' && next.from === caret) next = tokenAt(text, next.to, options)
  return next?.t === 'op' && BINARY.has(next.op)
}

/**
 * The place under `caret` in a formula row's `text` (the editor's canonical
 * text, links as `[[id:…][label]]`, in the workspace's marks): what it takes,
 * the word the caret ends, and the innermost function call around it.
 */
export function formulaSlotAt(text: string, caret: number, options: FormulaOptions): FormulaCaret {
  const split = splitFormula(text)
  if (split === null || caret < split.bodyFrom) return NONE
  const { tokens, stopped } = tokensUpTo(text, split.bodyFrom, caret, options)
  tokens.pop() // the `end` token
  const walk = new Walk()
  if (stopped) {
    walk.run(tokens)
    return { slot: null, word: null, call: walk.call(), field: null }
  }
  const last = tokens[tokens.length - 1]
  const word = last?.t === 'ident' && last.to === caret ? last : null
  if (word !== null) tokens.pop()
  walk.run(tokens)
  let slot = walk.slot()
  if (slot?.shape === 'either' && operatorFollows(text, caret, options)) slot = { shape: 'value', takes: slot.takes }
  return {
    slot,
    word: slot !== null && word !== null ? { from: word.from, to: word.to, end: wordEnd(text, caret, options), text: word.name } : null,
    call: walk.call(),
    field: walk.field(),
  }
}
