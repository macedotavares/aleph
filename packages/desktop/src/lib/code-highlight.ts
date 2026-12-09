// Colouring a code block (C3, docs/plans/code-and-type.md).
//
// highlight.js finds the tokens; the browser's highlight API paints them.
// `CSS.highlights` colours ranges of text where they are, with no element
// around them, so the editor's DOM stays one text node: the caret, the
// selection, composition and undo behave as in any row. One `Highlight`
// per colour, shared by every code block on screen; each block adds its
// ranges and takes them back.
//
// The tokens come from highlight.js's public output, its HTML, read back
// into offsets: the text it holds is the code, character for character.

import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import css from 'highlight.js/lib/languages/css'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import lisp from 'highlight.js/lib/languages/lisp'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import { CODE_LANGUAGES, present } from '@aleph/shared'

const GRAMMARS = { bash, c, cpp, css, go, java, javascript, json, lisp, markdown, python, rust, sql, typescript, xml, yaml }
for (const [id, grammar] of Object.entries(GRAMMARS)) hljs.registerLanguage(id, grammar)
const IDS = CODE_LANGUAGES.map(l => l.id)

/** The eight colours highlight.js's scopes fold into, each a `--code-*` token. */
type CodeColor = 'keyword' | 'string' | 'number' | 'comment' | 'title' | 'type' | 'attr' | 'meta'
const CODE_COLORS: readonly CodeColor[] = ['keyword', 'string', 'number', 'comment', 'title', 'type', 'attr', 'meta']

const SCOPE_COLORS: Record<string, CodeColor> = {
  keyword: 'keyword',
  'selector-tag': 'keyword',
  doctag: 'keyword',
  tag: 'keyword',
  name: 'keyword',
  string: 'string',
  regexp: 'string',
  char: 'string',
  'selector-attr': 'string',
  'selector-pseudo': 'string',
  addition: 'string',
  number: 'number',
  literal: 'number',
  symbol: 'number',
  comment: 'comment',
  quote: 'comment',
  deletion: 'comment',
  title: 'title',
  section: 'title',
  type: 'type',
  built_in: 'type',
  class: 'type',
  attr: 'attr',
  attribute: 'attr',
  property: 'attr',
  variable: 'attr',
  'template-variable': 'attr',
  'selector-id': 'attr',
  'selector-class': 'attr',
  params: 'attr',
  meta: 'meta',
  bullet: 'meta',
  link: 'meta',
  subst: 'meta',
  'template-tag': 'meta',
}

/** A stretch of the code and its colour. */
export interface CodeToken {
  start: number
  end: number
  color: CodeColor
}

const ENTITIES: Record<string, number> = { amp: 1, lt: 1, gt: 1, quot: 1, '#x27': 1 }
const OUTPUT = /<span class="([^"]*)">|<\/span>|&(amp|lt|gt|quot|#x27);|[^<&]+/gu

/** The colour of a span's classes: its first scope, `hljs-title function_` reading as `title`. */
function colorOf(classes: string): CodeColor | null {
  const first = classes.split(' ')[0] ?? ''
  if (!first.startsWith('hljs-')) return null
  return SCOPE_COLORS[first.slice(5)] ?? null
}

/** The colour of the innermost scope that has one; null when none does. */
function innermostColor(stack: ReadonlyArray<CodeColor | null>): CodeColor | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    const color = stack[i] ?? null
    if (color !== null) return color
  }
  return null
}

/** The token `[at, at + length)`, joined to the last one when it ends where this starts in the same colour. */
function addToken(tokens: CodeToken[], at: number, length: number, color: CodeColor): void {
  const last = tokens[tokens.length - 1]
  if (last?.end === at && last.color === color) last.end = at + length
  else tokens.push({ start: at, end: at + length, color })
}

/** highlight.js's HTML read back into tokens, the innermost colour winning. */
function readOutput(html: string): CodeToken[] {
  const tokens: CodeToken[] = []
  const stack: Array<CodeColor | null> = []
  let at = 0
  for (const m of html.matchAll(OUTPUT)) {
    if (m[1] !== undefined) {
      stack.push(colorOf(m[1]))
      continue
    }
    if (m[0] === '</span>') {
      stack.pop()
      continue
    }
    const length = m[2] !== undefined && ENTITIES[m[2]] ? 1 : m[0].length
    const color = innermostColor(stack)
    if (color !== null) addToken(tokens, at, length, color)
    at += length
  }
  return tokens
}

/** The tokens of `code` in the bundled language `id`. None for a language the app lacks. */
export function codeTokens(code: string, id: string | null): CodeToken[] {
  if (id === null || !IDS.includes(id) || code === '') return []
  return readOutput(hljs.highlight(code, { language: id, ignoreIllegals: true }).value)
}

/**
 * highlight.js's guess counts when it scores this much, and this much more
 * than the runner-up, unless the runner-up is kin (JavaScript and
 * TypeScript, C and C++), whose grammars score the same code alike.
 * Measured on short snippets: a guess below these reads prose as CSS.
 */
const DETECT_FLOOR = 3
const DETECT_LEAD = 1
const KIN = [['javascript', 'typescript'], ['c', 'cpp']]
/** Detection reads this much of the code: enough to tell, and quick on a long block. */
const DETECT_SPAN = 2000

/** The bundled language `code` reads as, or null when nothing reads it with confidence. */
export function detectLanguage(code: string): string | null {
  const sample = code.slice(0, DETECT_SPAN)
  if (sample.replace(/\s/gu, '').length < 8) return null
  const found = hljs.highlightAuto(sample, IDS)
  if (found.language === undefined || found.relevance < DETECT_FLOOR) return null
  const second = found.secondBest
  const kin = second?.language !== undefined && KIN.some(k => k.includes(present(found.language)) && k.includes(present(second.language)))
  if (second !== undefined && !kin && found.relevance - second.relevance < DETECT_LEAD) return null
  return found.language
}

// ── Painting ───────────────────────────────────────────────────────────────

const painted = new WeakMap<Element, Range[][]>()

function highlightFor(color: CodeColor): Highlight | null {
  if (typeof CSS === 'undefined' || !('highlights' in CSS)) return null
  const name = `code-${color}`
  let h = CSS.highlights.get(name)
  if (h === undefined) {
    h = new Highlight()
    CSS.highlights.set(name, h)
  }
  return h
}

/** Take `el`'s colours off. */
export function clearCode(el: Element): void {
  const ranges = painted.get(el)
  if (ranges === undefined) return
  CODE_COLORS.forEach((color, i) => {
    const h = highlightFor(color)
    for (const r of ranges[i] ?? []) h?.delete(r)
  })
  painted.delete(el)
}

/**
 * Colour `el`'s code with `tokens`. The code is `el`'s first text node, as
 * the editor keeps it; a DOM in any other shape (mid-composition) is left
 * uncoloured until the next paint.
 */
export function paintCode(el: Element, tokens: readonly CodeToken[]): void {
  clearCode(el)
  const text = el.firstChild
  if (text?.nodeType !== Node.TEXT_NODE) return
  const length = (text as Text).length
  const byColor: Range[][] = CODE_COLORS.map(() => [])
  for (const t of tokens) {
    if (t.end > length) break
    const r = document.createRange()
    r.setStart(text, t.start)
    r.setEnd(text, t.end)
    present(byColor[CODE_COLORS.indexOf(t.color)]).push(r)
  }
  CODE_COLORS.forEach((color, i) => {
    const h = highlightFor(color)
    for (const r of present(byColor[i])) h?.add(r)
  })
  painted.set(el, byColor)
}
