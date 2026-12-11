// The formula's tokens (FX1, docs/plans/fx1-the-formula-language.md §3).
// Links are Org's `[[id:…][label]]`, their labels escaped as `org-label.ts`
// writes them, so a label's end is its first `]]`. A `[` right before a
// link opens a field read (`[[id:x][X]][[[id:f][F]]]`), as Org's own syntax
// reads it. Inside a field's brackets with no link, everything up to the `]`
// is one name, as typed (FX4, `[@Unit price]`). Zero-width spaces, which Org's escapes put in text, are space,
// and inside a string they are nothing (FX2, the stored form's escape,
// `stored.ts`), so an escape never changes a value.

import { ZWSP } from '../org-code.js'
import { unescapeOrgLabel } from '../org-label.js'
import type { FormulaLink, FormulaOptions } from '../types/formula.js'
import { present } from '../present'

export type Token =
  | { readonly t: 'num'; readonly value: number; readonly from: number; readonly to: number }
  | { readonly t: 'str'; readonly value: string; readonly from: number; readonly to: number }
  | { readonly t: 'link'; readonly link: FormulaLink; readonly from: number; readonly to: number }
  | { readonly t: 'other-link'; readonly from: number; readonly to: number }
  | { readonly t: 'ident'; readonly name: string; readonly from: number; readonly to: number }
  /** What a field's brackets hold when no link opens them: up to the `]` or the end, trimmed, without zero-width spaces (FX4). */
  | { readonly t: 'field-name'; readonly name: string; readonly from: number; readonly to: number }
  | { readonly t: 'op'; readonly op: string; readonly from: number; readonly to: number }
  | { readonly t: '(' | ')' | '[' | ']' | '[@' | 'sep' | 'end'; readonly from: number; readonly to: number }

/** Where the text stops parsing. */
export class FormulaSyntaxError extends Error {
  /** `unlinked`: the bare word a `[` follows, which names no link (backlog #1563). */
  constructor(
    readonly at: number,
    readonly unlinked?: string,
  ) {
    super(`The formula stops parsing at ${at}`)
  }
}

const SPACE = new Set([' ', '\t', ' ', ' ', ZWSP])
const IDENT_START = /[\p{L}_]/u
const IDENT_PART = /[\p{L}\p{N}_.]/u
const DIGIT = /[0-9]/

function isDigit(c: string | undefined): boolean {
  return c !== undefined && DIGIT.test(c)
}

/** An Org link starting at `i`: a block's (`id:`) or another, and where it ends. */
export function readFormulaLink(
  text: string,
  i: number,
): { readonly end: number; readonly link: FormulaLink | null } | null {
  if (!text.startsWith('[[', i)) return null
  let j = i + 2
  while (j < text.length && text[j] !== ']' && text[j] !== '[') j++
  if (j >= text.length || text[j] !== ']' || j === i + 2) return null
  const path = text.slice(i + 2, j)
  let end: number
  let label: string | null
  if (text[j + 1] === ']') {
    end = j + 2
    label = null
  } else if (text[j + 1] === '[') {
    const close = text.indexOf(']]', j + 2)
    if (close < 0) return null
    label = text.slice(j + 2, close)
    end = close + 2
  } else {
    return null
  }
  if (!path.startsWith('id:')) return { end, link: null }
  const id = path.slice(3)
  return { end, link: { id, label: label === null ? id : unescapeOrgLabel(label) } }
}

function readNumber(text: string, from: number, mark: string): Token {
  let i = from
  while (isDigit(text[i])) i++
  let digits = text.slice(from, i)
  if (text[i] === mark && isDigit(text[i + 1])) {
    const fracFrom = i + 1
    i++
    while (isDigit(text[i])) i++
    digits += '.' + text.slice(fracFrom, i)
  }
  if (text[i] === 'E' || text[i] === 'e') {
    const sign = text[i + 1] === '+' || text[i + 1] === '-' ? 1 : 0
    if (isDigit(text[i + 1 + sign])) {
      const expFrom = i
      i += 1 + sign
      while (isDigit(text[i])) i++
      digits += text.slice(expFrom, i)
    }
  }
  return { t: 'num', value: Number(digits.startsWith('.') ? '0' + digits : digits), from, to: i }
}

function readString(text: string, from: number): Token {
  let value = ''
  let i = from + 1
  for (;;) {
    if (i >= text.length) throw new FormulaSyntaxError(from)
    if (text[i] === '"') {
      if (text[i + 1] !== '"') return { t: 'str', value, from, to: i + 1 }
      value += '"'
      i += 2
      continue
    }
    if (text[i] !== ZWSP) value += text.charAt(i)
    i++
  }
}

function readOpenBracket(text: string, from: number): Token {
  if (text[from + 1] === '@') return { t: '[@', from, to: from + 2 }
  const read = readFormulaLink(text, from)
  if (read === null) return { t: '[', from, to: from + 1 }
  return read.link === null ? { t: 'other-link', from, to: read.end } : { t: 'link', link: read.link, from, to: read.end }
}

function readSymbol(text: string, from: number, c: string, mark: string): Token {
  if (c === ']' || c === '(' || c === ')') return { t: c, from, to: from + 1 }
  if (c === ';' || (c === ',' && mark === '.')) return { t: 'sep', from, to: from + 1 }
  const two = text.slice(from, from + 2)
  if (two === '<=' || two === '>=' || two === '<>') return { t: 'op', op: two, from, to: from + 2 }
  if ('=<>+-*/^&%'.includes(c)) return { t: 'op', op: c, from, to: from + 1 }
  if (IDENT_START.test(c)) {
    let i = from
    while (i < text.length && IDENT_PART.test(present(text[i]))) i++
    return { t: 'ident', name: text.slice(from, i), from, to: i }
  }
  throw new FormulaSyntaxError(from)
}

function readToken(text: string, i: number, c: string, mark: string): Token {
  if (isDigit(c) || (c === mark && isDigit(text[i + 1]))) return readNumber(text, i, mark)
  if (c === '"') return readString(text, i)
  if (c === '[') return readOpenBracket(text, i)
  return readSymbol(text, i, c, mark)
}

/** The first token of `text` from `start`, spaces skipped; an `end` token when none follows, null where the text doesn't lex. */
export function tokenAt(text: string, start: number, options: FormulaOptions): Token | null {
  let i = start
  while (i < text.length && SPACE.has(present(text[i]))) i++
  if (i >= text.length) return { t: 'end', from: text.length, to: text.length }
  try {
    return readToken(text, i, present(text[i]), options.decimalMark)
  } catch (e) {
    if (e instanceof FormulaSyntaxError) return null
    throw e
  }
}

/**
 * The name a field's brackets hold from `from`, just after `[` or `[@`, when
 * no block link opens them (FX4): up to the next `]` or the end, so it may
 * hold spaces and any mark. Null when a link comes first, spaces aside.
 */
function fieldNameAt(text: string, from: number): Token | null {
  let j = from
  while (j < text.length && SPACE.has(present(text[j]))) j++
  if (readFormulaLink(text, j) !== null) return null
  const close = text.indexOf(']', from)
  const to = close < 0 ? text.length : close
  return { t: 'field-name', name: text.slice(from, to).split(ZWSP).join('').trim(), from, to }
}

/** The tokens of `text` from `start`, ending with an `end` token. */
export function lexFormula(text: string, start: number, options: FormulaOptions): Token[] {
  const tokens: Token[] = []
  let i = start
  while (i < text.length) {
    const c = present(text[i])
    if (SPACE.has(c)) {
      i++
      continue
    }
    const token = readToken(text, i, c, options.decimalMark)
    tokens.push(token)
    i = token.to
    if (token.t === '[' || token.t === '[@') {
      const name = fieldNameAt(text, i)
      if (name !== null) {
        tokens.push(name)
        i = name.to
      }
    }
  }
  tokens.push({ t: 'end', from: text.length, to: text.length })
  return tokens
}
