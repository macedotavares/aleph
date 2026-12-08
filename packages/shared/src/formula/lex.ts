// The formula's tokens (FX1, docs/plans/fx1-the-formula-language.md §3).
// Links are Org's `[[id:…][label]]`, their labels escaped as `org-label.ts`
// writes them, so a label's end is its first `]]`. A `[` right before a
// link opens a field read (`[[id:x][X]][[[id:f][F]]]`), as Org's own syntax
// reads it. Zero-width spaces, which Org's escapes put in text, are space,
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
  | { readonly t: 'op'; readonly op: string; readonly from: number; readonly to: number }
  | { readonly t: '(' | ')' | '[' | ']' | '[@' | 'sep' | 'end'; readonly from: number; readonly to: number }

/** Where the text stops parsing. */
export class FormulaSyntaxError extends Error {
  constructor(readonly at: number) {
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

/** The tokens of `text` from `start`, ending with an `end` token. */
export function lexFormula(text: string, start: number, options: FormulaOptions): Token[] {
  const tokens: Token[] = []
  const mark = options.decimalMark
  let i = start
  while (i < text.length) {
    const c = present(text[i])
    if (SPACE.has(c)) {
      i++
      continue
    }
    const from = i
    if (isDigit(c) || (c === mark && isDigit(text[i + 1]))) {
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
      tokens.push({ t: 'num', value: Number(digits.startsWith('.') ? '0' + digits : digits), from, to: i })
      continue
    }
    if (c === '"') {
      let value = ''
      i++
      for (;;) {
        if (i >= text.length) throw new FormulaSyntaxError(from)
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            value += '"'
            i += 2
            continue
          }
          i++
          break
        }
        if (text[i] !== ZWSP) value += text.charAt(i)
        i++
      }
      tokens.push({ t: 'str', value, from, to: i })
      continue
    }
    if (c === '[') {
      if (text[i + 1] === '@') {
        tokens.push({ t: '[@', from, to: i + 2 })
        i += 2
        continue
      }
      const read = readFormulaLink(text, i)
      if (read !== null) {
        tokens.push(read.link === null ? { t: 'other-link', from, to: read.end } : { t: 'link', link: read.link, from, to: read.end })
        i = read.end
        continue
      }
      tokens.push({ t: '[', from, to: i + 1 })
      i++
      continue
    }
    if (c === ']' || c === '(' || c === ')') {
      tokens.push({ t: c, from, to: i + 1 })
      i++
      continue
    }
    if (c === ';' || (c === ',' && mark === '.')) {
      tokens.push({ t: 'sep', from, to: i + 1 })
      i++
      continue
    }
    const two = text.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '<>') {
      tokens.push({ t: 'op', op: two, from, to: i + 2 })
      i += 2
      continue
    }
    if ('=<>+-*/^&%'.includes(c)) {
      tokens.push({ t: 'op', op: c, from, to: i + 1 })
      i++
      continue
    }
    if (IDENT_START.test(c)) {
      while (i < text.length && IDENT_PART.test(present(text[i]))) i++
      tokens.push({ t: 'ident', name: text.slice(from, i), from, to: i })
      continue
    }
    throw new FormulaSyntaxError(from)
  }
  tokens.push({ t: 'end', from: text.length, to: text.length })
  return tokens
}
