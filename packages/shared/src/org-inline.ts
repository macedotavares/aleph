// A heading's inline markup (E1, docs/plans/inline-emphasis.md), on top of
// C2's inline code (./org-code.ts): Org's emphasis, `*bold*`, `/italic/`,
// `_underline_` and `+strike+`, nested as Org nests them, around links and
// code as Org allows; and highlight, Obsidian's `==text==`
// (docs/plans/selection-toolbar.md), by the same rule with a two-character
// marker, read ahead of C2's `=code=`.
//
// Org's rule (checked in Org 9.8.7): a marker after whitespace, the start or
// one of `-('"{`, no whitespace just inside either marker, a closing marker
// before whitespace, the end or one of `-.,:!?;'")}[`, the first one that
// fits. Inside an emphasis, its contents' edges count as the start and the
// end, so `*/x/*` is bold holding italic. A zero-width space counts as
// whitespace, which makes it Org's escape.
//
// The model is flat: every character, code span and link carries the set of
// styles on it (`InlinePiece.em`). The reader flattens Org's nesting into
// it; the writer makes the nesting back, escaping wherever Org's rule would
// read the text otherwise, and checks its output with the reader.
//
// Links are found by the callers, who hand them in as atoms: kept whole,
// never read for markup, and seen from outside as their brackets. A formula
// in a sentence, `{=…}`, is an atom too (FX5,
// docs/plans/fx5-formulas-in-a-sentence.md), and the writer ends with the
// escapes that make Emacs read it as text (`formula/inline.ts`).
//
// Where each marker may close is listed once a reading (`closersIn`), so a
// long run of openers that never close costs its length (#2022).

import { ZWSP, ZWSP_RE, backtickPieces, escapeCodeBody, isPost, isPre, isSpace, type Emphasis, type InlinePiece, type OrgCodeMark } from './org-code.js'
import { escapeInlineFormulas, storedInlineBody } from './formula/inline.js'
import { withoutEscapes } from './formula/stored.js'
import { inlineFormulaSpans, readInlineFormulaAt } from './link-spans.js'
import { present } from './present'
import { firstFrom } from './text-scan.js'
import type { FormulaOptions } from './types/formula.js'

/**
 * The styles, in the order the writer nests them, outermost first. Org reads
 * `==x==` as verbatim, which shows nothing inside it as markup, so highlight
 * goes innermost: `*==x==*` is bold to Emacs.
 */
export const EMPHASES: readonly Emphasis[] = ['bold', 'italic', 'underline', 'strike', 'highlight']
const MARK: Record<Emphasis, string> = { bold: '*', italic: '/', underline: '_', strike: '+', highlight: '==' }
/** The one-character markers; `=` is code's, and `==` highlight's. */
const BY_MARK: Record<string, Emphasis> = { '*': 'bold', '/': 'italic', _: 'underline', '+': 'strike' }

/** `em` in the writer's order, each style once. */
export function sortEmphasis(em: Iterable<Emphasis> | undefined): Emphasis[] {
  const set = new Set(em ?? [])
  return EMPHASES.filter((e) => set.has(e))
}

/** A key that two equal sets of styles share. */
export function emphasisKey(em: Iterable<Emphasis> | undefined): string {
  return sortEmphasis(em).join(' ')
}

/** A heading's text as the reader takes it: text, and links kept whole. */
export type InlineSegment = { kind: 'text'; text: string } | { kind: 'atom'; text: string }

/** What the reader finds; an atom by its segment's index. */
export type StyledPiece =
  | { kind: 'text'; text: string; em: Emphasis[] }
  | { kind: 'code'; text: string; mark: OrgCodeMark; em: Emphasis[] }
  | { kind: 'atom'; index: number; em: Emphasis[] }

interface Atom {
  start: number
  end: number
  index: number
}

/** A span the scanner found, both markers taken in. */
interface Span {
  start: number
  end: number
  mark: string
}

/** The atom of `atoms`, in their order in the text, that covers `j`. */
function atomOver(atoms: readonly Atom[], starts: readonly number[], j: number): Atom | undefined {
  const atom = atoms[firstFrom(starts, j + 1) - 1]
  return atom !== undefined && j < atom.end ? atom : undefined
}

/**
 * Where a span's marker may close in `s` from `from` to `to`, by Org's rule:
 * `mark` after a non-space and before what may follow a span.
 */
function closersIn(s: string, from: number, to: number, mark: string): number[] {
  const places: number[] = []
  for (let j = s.indexOf(mark, from); j >= 0 && j < to; j = s.indexOf(mark, j + 1)) {
    if (!isSpace(s[j - 1]) && isPost(s[j + mark.length])) places.push(j)
  }
  return places
}

/** Where a marker closes: the first place from `at` with its closing marker inside `end`, or at `end` itself when that is an emphasis's `edge`; -1 when none. */
type CloserOf = (mark: string, at: number, end: number, edge: boolean) => number

/**
 * The closers of one reading of `s`, each marker's listed at its first opener.
 * Emphasis and highlight step over `atoms`; code, which ends before the next
 * one, takes every place.
 */
function closersOf(s: string, atoms: readonly Atom[], starts: readonly number[], from: number, to: number): CloserOf {
  const lists = new Map<string, number[]>()
  const covered = (mark: string, j: number) => mark !== '~' && mark !== '=' && atomOver(atoms, starts, j) !== undefined
  const list = (mark: string): number[] => {
    let places = lists.get(mark)
    if (places === undefined) {
      places = closersIn(s, from, to, mark).filter((j) => !covered(mark, j))
      lists.set(mark, places)
    }
    return places
  }
  return (mark, at, end, edge) => {
    const places = list(mark)
    const found = places[firstFrom(places, at)]
    if (found !== undefined && found + mark.length <= end) return found
    // An emphasis's contents end as a line does, whatever follows them.
    const last = end - mark.length
    return edge && last >= at && s.startsWith(mark, last) && !isSpace(s[last - 1]) && !covered(mark, last) ? last : -1
  }
}

/** Read `s` from `from` to `to`, with `atoms` kept whole. */
function scan(s: string, atoms: readonly Atom[], from = 0, to = s.length): { pieces: StyledPiece[]; spans: Span[] } {
  const atomAt = new Map(atoms.map((a) => [a.start, a]))
  // The atoms come in the text's order, so their starts are sorted.
  const starts = atoms.map((a) => a.start)
  const nextAtom = (i: number) => starts[firstFrom(starts, i)] ?? Infinity
  const closerOf = closersOf(s, atoms, starts, from, to)
  const pieces: StyledPiece[] = []
  const spans: Span[] = []

  const parse = (a: number, b: number, em: Emphasis[], nested: boolean) => {
    // An emphasis's contents start and end as a line does.
    const preAt = (i: number) => (nested && i === a) || isPre(s[i - 1])
    let text = ''
    const flush = () => {
      const t = text.replace(ZWSP_RE, '')
      if (t !== '') pieces.push({ kind: 'text', text: t, em })
      text = ''
    }
    const codeAt = (i: number, limit: number): Span | null => {
      const c = s.charAt(i)
      if (c === '`') {
        const j = s.indexOf('`', i + 1)
        if (j < 0 || j >= limit || j === i + 1 || isSpace(s[i + 1]) || isSpace(s[j - 1])) return null
        return { start: i, end: j + 1, mark: c }
      }
      if (!preAt(i) || i + 1 >= limit || isSpace(s[i + 1])) return null
      const j = closerOf(c, i + 2, limit, nested && limit === b)
      return j < 0 ? null : { start: i, end: j + 1, mark: c }
    }
    // Highlight, `==…==`: Org's rule with a two-character marker.
    const highlightAt = (i: number): Span | null => {
      if (s[i + 1] !== '=' || !preAt(i) || i + 2 >= b || isSpace(s[i + 2])) return null
      const j = closerOf('==', i + 3, b, nested)
      return j < 0 ? null : { start: i, end: j + 2, mark: '==' }
    }
    const emAt = (i: number): Span | null => {
      const c = s.charAt(i)
      if (!preAt(i) || i + 1 >= b || isSpace(s[i + 1])) return null
      const j = closerOf(c, i + 2, b, nested)
      return j < 0 ? null : { start: i, end: j + 1, mark: c }
    }

    let i = a
    while (i < b) {
      const atom = atomAt.get(i)
      if (atom !== undefined) {
        flush()
        pieces.push({ kind: 'atom', index: atom.index, em })
        i = atom.end
        continue
      }
      const c = s.charAt(i)
      if (c === '=' && s[i + 1] === '=') {
        const span = highlightAt(i)
        if (span !== null) {
          flush()
          spans.push(span)
          parse(span.start + 2, span.end - 2, sortEmphasis([...em, 'highlight']), true)
          i = span.end
          continue
        }
      }
      if (c === '~' || c === '=' || c === '`') {
        const span = codeAt(i, Math.min(b, nextAtom(i + 1)))
        if (span !== null) {
          flush()
          spans.push(span)
          const body = s.slice(span.start + 1, span.end - 1).replace(ZWSP_RE, '')
          pieces.push({ kind: 'code', text: body, mark: c === '=' ? '=' : '~', em })
          i = span.end
          continue
        }
      } else if (BY_MARK[c] !== undefined) {
        const span = emAt(i)
        if (span !== null) {
          flush()
          spans.push(span)
          parse(span.start + 1, span.end - 1, sortEmphasis([...em, present(BY_MARK[c])]), true)
          i = span.end
          continue
        }
      }
      text += c
      i++
    }
    flush()
  }

  parse(from, to, [], false)
  // Neighbours of one style read as one: `*a* *b*` and its spaces.
  return { pieces: joinNeighbours(pieces), spans }
}

/** The pieces with each run of text pieces of one style joined into one. */
function joinNeighbours(pieces: readonly StyledPiece[]): StyledPiece[] {
  const joined: StyledPiece[] = []
  for (const p of pieces) {
    const last = joined[joined.length - 1]
    if (p.kind === 'text' && last?.kind === 'text' && emphasisKey(last.em) === emphasisKey(p.em)) last.text += p.text
    else joined.push(p)
  }
  return joined
}

/** The text, code and links `segments` hold, each with its styles. */
export function readStyled(segments: readonly InlineSegment[]): StyledPiece[] {
  let s = ''
  const atoms: Atom[] = []
  segments.forEach((seg, index) => {
    if (seg.kind === 'atom') atoms.push({ start: s.length, end: s.length + seg.text.length, index })
    s += seg.text
  })
  const settled = settleHighlight(scan(s, atoms).pieces, (p) => p.kind === 'atom')
  // Spaces the highlight came back to read as one with their neighbours.
  return joinNeighbours(settled)
}

/** One piece of a gap: it takes the highlight when the gap is joined, and a link in a gap that is not joined loses it. */
function settleOne(p: { em?: readonly Emphasis[] }, join: boolean, linkOutside: boolean): void {
  const em = p.em ?? []
  if (join && !em.includes('highlight')) p.em = sortEmphasis([...em, 'highlight'])
  else if (!join && linkOutside && em.includes('highlight')) p.em = em.filter((e) => e !== 'highlight')
}

/**
 * Highlight around links (docs/plans/selection-toolbar.md). Org reads
 * `==…==` as verbatim, and a link inside it as text, so the writer leaves
 * links out of a highlight: `==see== [[id:x][Ana]] ==now==`. This puts them
 * back. A stretch of spaces and links, a link among them, between two
 * highlighted pieces takes the highlight; anywhere else its links lose it,
 * which the file couldn't hold. The reader and the editor both settle by it,
 * so what the editor shows is what the file reads back.
 */
export function settleHighlight<T extends { kind: string; em?: readonly Emphasis[] }>(pieces: readonly T[], isLink: (p: T) => boolean): T[] {
  const out = pieces.map((p) => ({ ...p }))
  const blank = (p: T) => p.kind === 'text' && (p as unknown as { text: string }).text.replace(ZWSP_RE, '').trim() === ''
  const gap = (p: T | undefined) => p !== undefined && (isLink(p) || blank(p))
  const lit = (p: T | undefined) => p?.em?.includes('highlight') === true
  let k = 0
  while (k < out.length) {
    if (!isLink(present(out[k]))) {
      k++
      continue
    }
    let a = k
    while (gap(out[a - 1])) a--
    let b = k
    while (gap(out[b + 1])) b++
    const join = lit(out[a - 1]) && lit(out[b + 1])
    for (let x = a; x <= b; x++) {
      const p = present(out[x])
      settleOne(p, join, !join && isLink(p))
    }
    k = b + 1
  }
  return out
}

/**
 * `s` from `from` to `to` as plain text: emphasis and code as their text,
 * with no markers, the characters around the stretch counting as Org sees
 * them.
 */
export function plainInline(s: string, from = 0, to = s.length): string {
  return scan(s, [], from, to)
    .pieces.map((p) => (p.kind === 'atom' ? '' : p.text))
    .join('')
}

// --- the writer ------------------------------------------------------------------

type Unit =
  | { kind: 'char'; ch: string; em: Set<Emphasis> }
  | { kind: 'code'; text: string; mark: OrgCodeMark; em: Set<Emphasis> }
  /** A link as written, or with `formula` a formula in a sentence. */
  | { kind: 'raw'; text: string; em: Set<Emphasis>; formula?: true }

const blank = (u: Unit) => u.kind === 'char' && isSpace(u.ch)

/**
 * The styles code can carry in Org. A style's marker in the code's text,
 * after a non-space and before a closing character, closes the style there
 * (`+~a+-~+` is strike holding `~a`). The writer escapes it with a zero-width
 * space in front, which can make the character before it close a style, or
 * the code, in turn, and so on back. Just inside the code's own marker no
 * escape fits, since a space there ends the code: a style that would close
 * there goes (`+~+-~+` can't be written, so `+-` is written as code alone).
 */
export function codeStyles(text: string, mark: OrgCodeMark, em: Iterable<Emphasis>): Emphasis[] {
  let styles = sortEmphasis(em)
  for (;;) {
    let b = escapeCodeBody(text, mark)
    let dropped: Emphasis | null = null
    for (let guard = 2 * b.length + 2; guard > 0; guard--) {
      const at = closingIn(b, mark, styles)
      if (at === null) break
      if (at.i === 0) {
        dropped = at.e
        break
      }
      b = b.slice(0, at.i) + ZWSP + b.slice(at.i)
    }
    if (dropped === null) return styles
    styles = styles.filter((e) => e !== dropped)
  }
}

/** The first marker in a code body that would close a style around it, or the code. */
function closingIn(b: string, mark: OrgCodeMark, styles: readonly Emphasis[]): { i: number; e: Emphasis | null } | null {
  for (let i = 0; i < b.length; i++) {
    // Before the body is the code's own marker, which is no space.
    if (i > 0 && isSpace(b[i - 1])) continue
    for (const e of styles) {
      const m = MARK[e]
      if (b.startsWith(m, i) && i + m.length < b.length && isPost(b[i + m.length])) return { i, e }
    }
    if (i > 0 && b[i] === mark && i + 1 < b.length && isPost(b[i + 1])) return { i, e: null }
  }
  return null
}

/**
 * The pieces as units, a character each, with Org's limits applied: a code
 * span's edge spaces go outside it, and so do an emphasis's (`* x*` isn't
 * bold), a style on nothing but spaces goes, and so does a style the code
 * under it can't carry (`codeStyles`).
 */
function unitsOf(pieces: readonly InlinePiece[]): Unit[] {
  const units = unitsFromPieces(pieces)
  for (const e of EMPHASES) trimEmphasis(units, e)
  return units
}

/** The pieces as units, a character each; a code span's edge spaces go outside it. */
function unitsFromPieces(pieces: readonly InlinePiece[]): Unit[] {
  const units: Unit[] = []
  const chars = (t: string, em: Set<Emphasis>) => {
    for (const ch of t.replace(ZWSP_RE, '')) units.push({ kind: 'char', ch, em: new Set(em) })
  }
  for (const p of pieces) {
    const em = new Set(p.em ?? [])
    if (p.kind === 'text') chars(p.text, em)
    else if (p.kind === 'raw') {
      // Org's verbatim would take a link for text: highlight stops at it,
      // and the reader joins the two sides again (`settleHighlight`).
      em.delete('highlight')
      if (p.text !== '') units.push({ kind: 'raw', text: p.text, em })
    } else if (p.kind === 'formula') {
      for (const u of formulaUnits(p.body, em)) units.push(u)
    } else {
      const t = p.text.replace(ZWSP_RE, '')
      const lead = t.slice(0, t.length - t.trimStart().length)
      const body = t.slice(lead.length).replace(/\s+$/u, '')
      chars(lead, em)
      if (body !== '') units.push({ kind: 'code', text: body, mark: p.mark, em: new Set(codeStyles(body, p.mark, em)) })
      chars(t.slice(lead.length + body.length), em)
    }
  }
  return units
}

/**
 * A formula in a sentence as its unit, written fresh: the escapes its body
 * came with go, and the ones the heading needs are put in at the end
 * (`escapeInlineFormulas`). Highlight stops at it, as at a link. A body that
 * would end early, or never, is no formula: its characters are text.
 */
function formulaUnits(body: string, em: Set<Emphasis>): Unit[] {
  const text = `{=${withoutEscapes(body)}}`
  if (readInlineFormulaAt(text, 0)?.end !== text.length) return Array.from(text, (ch): Unit => ({ kind: 'char', ch, em: new Set(em) }))
  em.delete('highlight')
  return [{ kind: 'raw', text, em, formula: true }]
}

/** Each run of units under style `e` drops the style from its edge spaces, and wholly when it is all spaces. */
function trimEmphasis(units: Unit[], e: Emphasis): void {
  let k = 0
  while (k < units.length) {
    if (!present(units[k]).em.has(e)) {
      k++
      continue
    }
    let end = k
    while (end < units.length && present(units[end]).em.has(e)) end++
    trimRun(units, k, end, e)
    k = end
  }
}

/** The units from `k` to `end`, one run under `e`: `e` goes from a space at either edge. */
function trimRun(units: Unit[], k: number, end: number, e: Emphasis): void {
  let first = k
  while (first < end && blank(present(units[first]))) first++
  let last = end - 1
  while (last >= first && blank(present(units[last]))) last--
  for (let x = k; x < end; x++) if (x < first || x > last) present(units[x]).em.delete(e)
}

/**
 * A heading's text from its pieces: emphasis in Org's markers, nested,
 * code as `~code~` (or `=code=`), links as given, and a zero-width space
 * wherever Org's rule would read the text otherwise. Checked with the
 * reader and escaped until it reads back as the pieces.
 */
export function writeInline(pieces: readonly InlinePiece[]): string {
  const units = unitsOf(pieces)
  let out = ''
  const intended: Span[] = []
  const raws: Atom[] = []
  const formulas: Atom[] = []
  const stack: Array<{ e: Emphasis; start: number }> = []
  // What was written last: a marker that opens, one that closes (or a code
  // span's end, which needs what follows to close it), or anything else.
  let last: 'open' | 'close' | 'other' = 'other'

  // Read through a function: the closures below change `last`.
  const justOpened = () => last === 'open'
  /** Before `first`, the next character out: a closing marker wants room. */
  const room = (first: string | undefined) => {
    if (last === 'close' && !isPost(first)) out += ZWSP
  }
  const open = (e: Emphasis) => {
    room(MARK[e][0])
    if (!justOpened() && !isPre(out[out.length - 1])) out += ZWSP
    stack.push({ e, start: out.length })
    out += MARK[e]
    last = 'open'
  }
  const close = () => {
    const top = present(stack.pop())
    out += MARK[top.e]
    intended.push({ start: top.start, end: out.length, mark: MARK[top.e] })
    last = 'close'
  }

  for (const u of units) {
    const below = stack.findIndex((x) => !u.em.has(x.e))
    if (below >= 0) while (stack.length > below) close()
    const opening = EMPHASES.filter((e) => u.em.has(e) && !stack.some((x) => x.e === e))
    // A style opened again after a close can't start on a space: it goes
    // before the markers, with the styles still open.
    if (opening.length > 0 && blank(u)) {
      room((u as { ch: string }).ch)
      out += (u as { ch: string }).ch
      last = 'other'
      u.em = new Set(stack.map((x) => x.e))
      continue
    }
    for (const e of opening) open(e)
    if (u.kind === 'char') {
      room(u.ch)
      out += u.ch
      last = 'other'
    } else if (u.kind === 'raw') {
      room(u.text[0])
      const atom = { start: out.length, end: out.length + u.text.length, index: raws.length }
      raws.push(atom)
      if (u.formula) formulas.push(atom)
      out += u.text
      last = 'other'
    } else {
      const mark = codeMarkFor(u.text, u.mark)
      room(mark)
      // An opening marker just written is the contents' start, which counts.
      if (!justOpened() && !isPre(out[out.length - 1])) out += ZWSP
      const start = out.length
      out += mark + escapeCodeBody(u.text, mark) + mark
      intended.push({ start, end: out.length, mark })
      last = 'close'
    }
  }
  while (stack.length > 0) close()

  // Read it back. A span the writer didn't mean takes a zero-width space
  // just inside its first marker (between a highlight's two); one that ends
  // early, before its early closing marker.
  const insert = (at: number) => {
    out = out.slice(0, at) + ZWSP + out.slice(at)
    for (const r of [...intended, ...raws]) {
      if (r.start >= at) r.start++
      if (r.end >= at) r.end++
    }
  }
  for (let guard = out.length + 1; guard > 0; guard--) {
    const found = scan(out, raws).spans
    const meant = (sp: Span) => intended.some((m) => m.start === sp.start && m.end === sp.end && m.mark === sp.mark)
    const wrong = found.find((sp) => !meant(sp))
    if (wrong === undefined) break
    const early = intended.find((m) => m.start === wrong.start && m.mark === wrong.mark && wrong.end < m.end)
    insert(early !== undefined ? wrong.end - wrong.mark.length : wrong.start + 1)
  }
  if (!out.includes('{=')) return out
  // A `{=…}` the pieces hold as text would read back as a formula: a
  // zero-width space between its `{` and `=` keeps it text (FX5 2.4).
  for (let at = strayFormulaAt(out, formulas), guard = out.length; at >= 0 && guard > 0; at = strayFormulaAt(out, formulas), guard--) insert(at + 1)
  return escapeInlineFormulas(out)
}

/** Where `out` holds a `{=…}` that no formula piece wrote, the first one; -1 when it holds none. */
function strayFormulaAt(out: string, formulas: readonly Atom[]): number {
  const stray = inlineFormulaSpans(out).find(([start]) => !formulas.some((f) => f.start === start))
  return stray === undefined ? -1 : stray[0]
}

/**
 * The marker code is written with: its own, but verbatim (`=…=`, from Emacs)
 * whose text starts with `=` is written as code (`~…~`). Its marker and that
 * `=` would open a highlight, which any later `==` could close, and no
 * escape fits just inside a marker.
 */
export function codeMarkFor(text: string, mark: OrgCodeMark): OrgCodeMark {
  return mark === '=' && text.startsWith('=') ? '~' : mark
}

/**
 * `text` as the editor reads what is typed or pasted: its backtick pairs as
 * code, and each whole `{=…}` outside code a formula in a sentence, as the
 * editor's repair wraps one (`repairInlineFormulas`). A formula's body is
 * read at `options`, the marks it was typed at, and kept in the stored form
 * (FX5 2.1, 2.10). Every row of a paste of several lines reads this way
 * (backlog #1570).
 */
export function textToContent(text: string, options: FormulaOptions): string {
  return writeInline(backtickPieces(text).flatMap((p) => (p.kind === 'text' ? typedFormulaPieces(p.text, options) : [p])))
}

/** Plain text as its text and the formulas in a sentence it holds whole, each body in the stored form. */
function typedFormulaPieces(text: string, options: FormulaOptions): InlinePiece[] {
  const spans = inlineFormulaSpans(text)
  if (spans.length === 0) return [{ kind: 'text', text }]
  const out: InlinePiece[] = []
  let at = 0
  for (const [start, end] of spans) {
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start) })
    out.push({ kind: 'formula', body: storedInlineBody(text.slice(start + 2, end - 1), options) })
    at = end
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) })
  return out
}

/** Org's emphasis marker for a style, and the style a marker makes. */
export function emphasisMark(e: Emphasis): string {
  return MARK[e]
}
export function emphasisOfMark(c: string): Emphasis | undefined {
  return BY_MARK[c]
}

/**
 * Typed text that has just closed an emphasis at `caret`: Org's rule reads a
 * span whose closing marker ends just before the caret (`*`, or highlight's
 * second `=`). The span's start and end in `text`, markers included, or null.
 */
export function emphasisClosedAt(text: string, caret: number): { start: number; end: number; em: Emphasis } | null {
  const closing = text[caret - 1]
  const em = closing === undefined ? undefined : closing === '=' && text[caret - 2] === '=' ? 'highlight' : BY_MARK[closing]
  if (em === undefined || caret < 2 * MARK[em].length + 1) return null
  for (const sp of scan(text, []).spans) {
    if (sp.end === caret && sp.mark === MARK[em]) return { start: sp.start, end: sp.end, em }
  }
  return null
}
