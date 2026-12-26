// A shared row's text, as a shared node's document holds it
// (docs/plans/shared-node.md, D2 to D4): the row's characters in one Loro
// text, its formatting as marks. An emphasis and inline code are marks over a
// stretch. Each piece kept whole (a mention, a web link, a file chip, a
// formula in a sentence) is one placeholder character, `ATOM_CHAR`, under a
// mark that doesn't grow. A mention's mark carries its node's id and never
// its label: each member's Aleph writes the label from its own index, and a
// node its index doesn't hold reads "private node" (D4).
//
// These are the plain functions around that text: reading a stored row into
// it, writing it back through the product's one writer (`writeInline`, or a
// formula row's `formulaStoredText`),
// reading Loro's delta, finding what a typed edit changed, and which marks
// make the document's row read as the editor's. Offsets are UTF-16 code
// units, which is what Loro's text takes in the window and what a string's
// `slice` counts. First written in the multiplayer spike (branch `server`),
// which shared plain text and mentions alone.

import { FILE_FORMULA_OPTIONS } from './formula/canonical.js'
import { formulaStoredText } from './formula/stored.js'
import type { Emphasis, InlinePiece, OrgCodeMark } from './org-code.js'
import { EMPHASES, emphasisKey, sortEmphasis, writeInline } from './org-inline.js'
import { formatOrgLink } from './org-label.js'
import { formatOrgWebLink } from './org-web-link.js'
import { linkPieces, type LinkPiece } from './row-text.js'
import type { SharedMarkKey } from './shared-document.js'
import { formatOrgFileLink } from './types/assets.js'
import { FORMULA_KIND, type BlockKind } from './types/block.js'

/** The one character a piece kept whole takes in the shared text: U+FFFC, the object replacement character. */
export const ATOM_CHAR = '\uFFFC'

/** The label a mention of a node this member's index doesn't hold is written with (D4). */
export const PRIVATE_NODE_LABEL = 'private node'

/** A style over a stretch of a shared row, from `start` up to `end`: an emphasis, or inline code with the marker its file writes. */
export type SharedRange = { kind: Emphasis; start: number; end: number } | { kind: 'code'; mark: OrgCodeMark; start: number; end: number }

/**
 * A piece kept whole: the shared text holds `ATOM_CHAR` at `at`. A mention
 * (`pill`) by its node's id alone, a web link by its address and label, a file
 * chip by its path and label, and a formula in a sentence by its body in the
 * stored form.
 */
export type SharedAtom =
  | { kind: 'pill'; at: number; id: string }
  | { kind: 'web'; at: number; href: string; label: string }
  | { kind: 'file'; at: number; path: string; label: string }
  | { kind: 'formula'; at: number; body: string }

export type SharedSpan = SharedRange | SharedAtom

/**
 * A row's text as the shared document holds it: its characters, and its
 * spans in order of place. Each emphasis and each code marker is one span
 * for each stretch it covers, however the row's pieces cut it.
 */
export interface SharedRowText {
  text: string
  spans: SharedSpan[]
}

/** The label a member's Aleph writes for the node `id`, unescaped, or null where its index holds no such node. */
export type LabelOf = (id: string) => string | null

/** What one character carries. */
interface CharMarks {
  em: ReadonlySet<Emphasis>
  code: OrgCodeMark | null
  atom: SharedAtom | null
}

const ATOM_KINDS: ReadonlySet<SharedMarkKey> = new Set(['pill', 'web', 'file', 'formula'])
/** Every mark, in the order spans of one place are listed. */
const MARK_ORDER: readonly SharedMarkKey[] = [...EMPHASES, 'code', 'pill', 'web', 'file', 'formula']

const placeOf = (span: SharedSpan): number => ('at' in span ? span.at : span.start)
const bySpanPlace = (a: SharedSpan, b: SharedSpan): number => placeOf(a) - placeOf(b) || MARK_ORDER.indexOf(a.kind) - MARK_ORDER.indexOf(b.kind)

/** Each stretch of `values` holding one value that isn't null, with that value. */
function runsOf<T>(values: ReadonlyArray<T | null>, same: (a: T, b: T) => boolean): Array<{ start: number; end: number; value: T }> {
  const runs: Array<{ start: number; end: number; value: T }> = []
  for (let i = 0; i < values.length; i++) {
    const value = values[i] ?? null
    if (value === null) continue
    const last = runs.at(-1)
    if (last?.end === i && same(last.value, value)) last.end = i + 1
    else runs.push({ start: i, end: i + 1, value })
  }
  return runs
}

/** The spans of a text whose characters carry `marks`. An atom stands only on an `ATOM_CHAR`. */
function spansOf(text: string, marks: readonly CharMarks[]): SharedSpan[] {
  const spans: SharedSpan[] = []
  for (const e of EMPHASES) {
    const styled = marks.map((m) => (m.em.has(e) ? true : null))
    for (const { start, end } of runsOf(styled, () => true)) spans.push({ kind: e, start, end })
  }
  const code = marks.map((m) => m.code)
  for (const { start, end, value } of runsOf(code, (a, b) => a === b)) spans.push({ kind: 'code', mark: value, start, end })
  marks.forEach((m, i) => {
    if (m.atom !== null && text.charAt(i) === ATOM_CHAR) spans.push({ ...m.atom, at: i })
  })
  return spans.sort(bySpanPlace)
}

/** What each character of `row` carries. Where two spans of one kind cover a character, the later one counts. */
function marksOf(row: SharedRowText): CharMarks[] {
  const marks = Array.from({ length: row.text.length }, () => ({ em: new Set<Emphasis>(), code: null as OrgCodeMark | null, atom: null as SharedAtom | null }))
  for (const span of row.spans) {
    if ('at' in span) {
      const m = marks[span.at]
      if (m !== undefined) m.atom = span
      continue
    }
    for (let i = Math.max(0, span.start); i < Math.min(span.end, marks.length); i++) {
      const m = marks[i]
      if (m === undefined) continue
      if (span.kind === 'code') m.code = span.mark
      else m.em.add(span.kind)
    }
  }
  return marks
}

/** A piece of a stored row that is kept whole, as its atom at `at`. */
function atomOfPiece(piece: Exclude<LinkPiece, { kind: 'text' | 'code' }>, at: number): SharedAtom {
  if (piece.kind === 'link') return { kind: 'pill', at, id: piece.id }
  if (piece.kind === 'web') return { kind: 'web', at, href: piece.href, label: piece.label }
  if (piece.kind === 'file') return { kind: 'file', at, path: piece.path, label: piece.label }
  return { kind: 'formula', at, body: piece.body }
}

/**
 * A stored row as shared text: every piece `linkPieces` reads, with its
 * emphasis. A literal `ATOM_CHAR` in the row's text is dropped, since the
 * placeholder must stay unambiguous, so such a row doesn't come back whole
 * (`roundTrips`). A formula row's braces are its own, so none of them is
 * read as a formula in a sentence.
 */
export function toSharedText(content: string, kind?: BlockKind | null): SharedRowText {
  let text = ''
  const marks: CharMarks[] = []
  for (const piece of linkPieces(content, { formulas: kind !== FORMULA_KIND })) {
    const em = new Set(piece.em)
    if (piece.kind === 'text' || piece.kind === 'code') {
      const chars = piece.text.replaceAll(ATOM_CHAR, '')
      const code = piece.kind === 'code' ? piece.mark : null
      // One for each UTF-16 unit, as the offsets count, where `for…of` would give one for each code point.
      for (let left = chars.length; left > 0; left--) marks.push({ em, code, atom: null })
      text += chars
    } else {
      marks.push({ em, code: null, atom: atomOfPiece(piece, text.length) })
      text += ATOM_CHAR
    }
  }
  return { text, spans: spansOf(text, marks) }
}

/** An atom as the writer's piece, a mention labelled by `labelOf`. */
function pieceOfAtom(atom: SharedAtom, em: Emphasis[], labelOf: LabelOf): InlinePiece {
  if (atom.kind === 'pill') return { kind: 'raw', text: formatOrgLink(atom.id, labelOf(atom.id) ?? PRIVATE_NODE_LABEL), em }
  if (atom.kind === 'web') return { kind: 'raw', text: formatOrgWebLink(atom.href, atom.label), em }
  if (atom.kind === 'file') return { kind: 'raw', text: formatOrgFileLink(atom.path, atom.label), em }
  return { kind: 'formula', body: atom.body, em }
}

const sameStyle = (a: CharMarks, b: CharMarks): boolean => a.code === b.code && emphasisKey(a.em) === emphasisKey(b.em)

/**
 * A formula row's text in its stored form, with Org's escape, which the
 * shared text needn't carry. A formula holds no styles, so marks on it are
 * not written.
 */
function formulaRowText(row: SharedRowText, labelOf: LabelOf): string {
  const marks = marksOf(row)
  let typed = ''
  for (let i = 0; i < row.text.length; i++) {
    const char = row.text.charAt(i)
    const atom = marks[i]?.atom ?? null
    if (char !== ATOM_CHAR) typed += char
    else if (atom !== null) typed += writeInline([pieceOfAtom(atom, [], labelOf)])
  }
  return formulaStoredText(typed, FILE_FORMULA_OPTIONS)
}

/**
 * A shared row as stored text. A formula row is written in a formula's one
 * stored form (`formulaRowText`), and every other row by `writeInline`, so
 * that escaping follows the one rule every other writer follows. A mention's label is
 * `labelOf`'s, and `private node` where that answers null. An `ATOM_CHAR` with
 * no atom at its place is dropped.
 */
export function fromSharedText(row: SharedRowText, labelOf: LabelOf, kind?: BlockKind | null): string {
  if (kind === FORMULA_KIND) return formulaRowText(row, labelOf)
  const marks = marksOf(row)
  const pieces: InlinePiece[] = []
  let run = ''
  let style: CharMarks | null = null
  const flush = () => {
    if (run !== '' && style !== null) {
      const em = sortEmphasis(style.em)
      pieces.push(style.code === null ? { kind: 'text', text: run, em } : { kind: 'code', text: run, mark: style.code, em })
    }
    run = ''
  }
  for (let i = 0; i < row.text.length; i++) {
    const m = marks[i]
    if (m === undefined) continue
    if (row.text.charAt(i) === ATOM_CHAR) {
      flush()
      style = null
      if (m.atom !== null) pieces.push(pieceOfAtom(m.atom, sortEmphasis(m.em), labelOf))
      continue
    }
    if (style === null || !sameStyle(style, m)) {
      flush()
      style = m
    }
    run += row.text.charAt(i)
  }
  flush()
  return writeInline(pieces)
}

/**
 * Whether a stored row comes back exactly from the shared text, its mentions
 * labelled by `labelOf`. A row that doesn't must not be bound to a shared
 * document, since the first remote change would rewrite it.
 */
export function roundTrips(content: string, labelOf: LabelOf, kind?: BlockKind | null): boolean {
  return fromSharedText(toSharedText(content, kind), labelOf, kind) === content
}

/** One piece of a Loro text's delta, as `toDelta()` gives it: some text, and the marks on it. */
export interface SharedDeltaPiece {
  insert?: string | undefined
  attributes?: Readonly<Record<string, unknown>> | undefined
}

/** A record with string fields `a` and `b`, or null. */
function pairOf<A extends string, B extends string>(value: unknown, a: A, b: B): Record<A | B, string> | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const first = record[a]
  const second = record[b]
  return typeof first === 'string' && typeof second === 'string' ? ({ [a]: first, [b]: second } as Record<A | B, string>) : null
}

/** The atom an `ATOM_CHAR` at `at` is, from the marks on it, or null when it carries none. */
function atomOfMarks(marks: Readonly<Record<string, unknown>>, at: number): SharedAtom | null {
  const pill = marks['pill']
  if (typeof pill === 'string') return { kind: 'pill', at, id: pill }
  const web = pairOf(marks['web'], 'href', 'label')
  if (web !== null) return { kind: 'web', at, ...web }
  const file = pairOf(marks['file'], 'path', 'label')
  if (file !== null) return { kind: 'file', at, ...file }
  const formula = marks['formula']
  return typeof formula === 'string' ? { kind: 'formula', at, body: formula } : null
}

/**
 * A Loro text's delta read as a shared row. Each `ATOM_CHAR` under an atom's
 * mark is one atom: Loro gives two neighbours with the same mark as one
 * piece. A character that isn't `ATOM_CHAR` under such a mark is text.
 */
export function sharedRowOfDelta(delta: readonly SharedDeltaPiece[]): SharedRowText {
  let text = ''
  const marks: CharMarks[] = []
  for (const piece of delta) {
    if (piece.insert === undefined) continue
    const attributes = piece.attributes ?? {}
    const em = new Set(EMPHASES.filter((e) => attributes[e] === true))
    const code = attributes['code'] === '~' || attributes['code'] === '=' ? attributes['code'] : null
    for (let i = 0; i < piece.insert.length; i++) {
      const atom = piece.insert.charAt(i) === ATOM_CHAR ? atomOfMarks(attributes, text.length + i) : null
      marks.push({ em, code, atom })
    }
    text += piece.insert
  }
  return { text, spans: spansOf(text, marks) }
}

/** A mark's value in the document: `true` for an emphasis, the marker for code, and what an atom carries (D3). */
export type SharedMarkValue = true | string | { href: string; label: string } | { path: string; label: string }

/** A mark to set over `start` up to `end`, which takes the place of any value of `key` there. */
export interface SharedMark {
  key: SharedMarkKey
  start: number
  end: number
  value: SharedMarkValue
}
/** A mark to clear over `start` up to `end`. */
export interface SharedUnmark {
  key: SharedMarkKey
  start: number
  end: number
}

/** The value of mark `key` on a character, or null when it has none. */
function valueAt(m: CharMarks | undefined, key: SharedMarkKey, onAtomChar: boolean): SharedMarkValue | null {
  if (m === undefined) return null
  if (key === 'code') return m.code
  if (!ATOM_KINDS.has(key)) return m.em.has(key as Emphasis) ? true : null
  const atom = m.atom
  if (atom?.kind !== key || !onAtomChar) return null
  if (atom.kind === 'pill') return atom.id
  if (atom.kind === 'web') return { href: atom.href, label: atom.label }
  if (atom.kind === 'file') return { path: atom.path, label: atom.label }
  return atom.body
}

const sameValue = (a: SharedMarkValue, b: SharedMarkValue): boolean => JSON.stringify(a) === JSON.stringify(b)

/** For mark `key`, at each character of `text`, the value to set there and whether to clear it, null for neither. */
function keyChanges(was: readonly CharMarks[], now: readonly CharMarks[], text: string, key: SharedMarkKey) {
  const toSet: Array<SharedMarkValue | null> = []
  const toClear: Array<true | null> = []
  // By UTF-16 unit, as the offsets count: a string's iterator would walk code points.
  for (let i = 0; i < text.length; i++) {
    const onAtomChar = text.charAt(i) === ATOM_CHAR
    const value = valueAt(now[i], key, onAtomChar)
    const old = valueAt(was[i], key, onAtomChar)
    toSet.push(value !== null && (old === null || !sameValue(old, value)) ? value : null)
    toClear.push(value === null && old !== null ? true : null)
  }
  return { toSet, toClear }
}

/**
 * The marks to set and to clear so that the document's row, which reads as
 * `before`, reads as `after`. The two hold one text: the editor's splice is
 * already in the document. Each atom is set on its own character, never as
 * one mark over two neighbours, since a letter typed between them would fall
 * inside such a mark and take it. Seeding a row is `markChanges` from its
 * bare text (`{ text, spans: [] }`).
 */
export function markChanges(before: SharedRowText, after: SharedRowText): { set: SharedMark[]; clear: SharedUnmark[] } {
  if (before.text !== after.text) throw new Error('markChanges compares two readings of one text.')
  const was = marksOf(before)
  const now = marksOf(after)
  const set: SharedMark[] = []
  const clear: SharedUnmark[] = []
  for (const key of MARK_ORDER) {
    const whole = ATOM_KINDS.has(key)
    const { toSet, toClear } = keyChanges(was, now, after.text, key)
    for (const run of runsOf(toSet, (a, b) => !whole && sameValue(a, b))) set.push({ key, start: run.start, end: run.end, value: run.value })
    for (const run of runsOf(toClear, () => !whole)) clear.push({ key, start: run.start, end: run.end })
  }
  return { set, clear }
}

/** One edit of a text: at `at`, `remove` characters go and `insert` takes their place. */
export interface TextSplice {
  at: number
  remove: number
  insert: string
}

/**
 * What changed from `before` to `after`, as one splice; null when they are equal.
 * A caret (where it stands in `after`) settles what a common prefix can't: typing
 * an `a` into `aaa` could have gone in anywhere. For a pure insertion the edit
 * ends at the caret, and for a pure deletion it starts there. The caret's guess
 * is taken only when the text before it and the text after the change both match,
 * and otherwise the splice is what the longest common prefix and suffix leave.
 * A splice never starts or ends inside a surrogate pair.
 */
export function spliceOf(before: string, after: string, caret: number | null): TextSplice | null {
  if (before === after) return null
  const guess = caret === null || caret < 0 || caret > after.length ? null : caretSplice(before, after, caret)
  if (guess !== null) return guess
  let start = 0
  const most = Math.min(before.length, after.length)
  while (start < most && before[start] === after[start]) start++
  if (start > 0 && isHighSurrogate(before, start - 1)) start--
  let end = 0
  while (end < most - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++
  if (end > 0 && isLowSurrogate(before, before.length - end)) end--
  return { at: start, remove: before.length - start - end, insert: after.slice(start, after.length - end) }
}

function caretSplice(before: string, after: string, caret: number): TextSplice | null {
  const grew = after.length - before.length
  if (grew === 0) return null
  const at = grew > 0 ? caret - grew : caret
  const remove = grew > 0 ? 0 : -grew
  const insert = grew > 0 ? after.slice(at, caret) : ''
  if (at < 0 || at + remove > before.length) return null
  if (before.slice(0, at) !== after.slice(0, at)) return null
  if (before.slice(at + remove) !== after.slice(at + insert.length)) return null
  if (splitsPair(before, at) || splitsPair(before, at + remove) || splitsPair(after, at) || splitsPair(after, at + insert.length)) return null
  return { at, remove, insert }
}

const isHighSurrogate = (s: string, i: number): boolean => {
  const c = s.charCodeAt(i)
  return c >= 0xd800 && c <= 0xdbff
}
const isLowSurrogate = (s: string, i: number): boolean => {
  const c = s.charCodeAt(i)
  return c >= 0xdc00 && c <= 0xdfff
}

/** Whether index `i` falls between the two halves of a surrogate pair. */
function splitsPair(s: string, i: number): boolean {
  return i > 0 && i < s.length && isHighSurrogate(s, i - 1) && isLowSurrogate(s, i)
}
