// A shared row's text, as the shared node's document holds it (the multiplayer
// spike, docs/plans/multiplayer-spike.md D5). The document keeps one Loro text
// per row: the row's characters, with each mention as one placeholder
// character (PILL_CHAR) that carries the mention's target and label beside it.
// These are the plain functions around that text: reading a stored row into it
// and writing it back through the product's one writer, mapping a caret between
// what the screen shows and what the document holds, and finding what a typed
// edit changed. Offsets are UTF-16 code units, which is what Loro's text takes
// in the window and what a string's `slice` counts.

import type { InlinePiece } from './org-code.js'
import { formatOrgLink } from './org-label.js'
import { writeInline } from './org-inline.js'
import { linkPieces } from './row-text.js'

/** The one character a mention takes in the shared text: U+FFFC, the object replacement character. */
export const PILL_CHAR = '\uFFFC'

/** A mention in a shared row: the shared text holds `PILL_CHAR` at `at`. */
export interface SharedPill {
  at: number
  id: string
  label: string
}

/** A row's text as the shared document holds it: its characters, and its mentions by where their placeholder stands. */
export interface SharedRowText {
  text: string
  pills: SharedPill[]
}

/** What a window is handed when it opens a shared node: its row ids, and the document to start from. */
export interface SharedNodeOpen {
  nodeId: string
  rows: string[]
  snapshot: Uint8Array
}

/**
 * A stored row as shared text, or null when the row holds anything the spike
 * doesn't share: inline code, a formula in a sentence, a file chip, a web link,
 * or any emphasis. Plain text and mentions (`[[id:…][label]]`) only. A literal
 * U+FFFC in the text is dropped, since the placeholder must stay unambiguous.
 */
export function toSharedText(content: string): SharedRowText | null {
  let text = ''
  const pills: SharedPill[] = []
  for (const piece of linkPieces(content)) {
    if (piece.em.length > 0) return null
    if (piece.kind === 'text') {
      text += piece.text.replaceAll(PILL_CHAR, '')
    } else if (piece.kind === 'link') {
      pills.push({ at: text.length, id: piece.id, label: piece.label })
      text += PILL_CHAR
    } else {
      return null
    }
  }
  return { text, pills }
}

/**
 * A shared row as stored text: its characters and each mention as a link,
 * written by `writeInline` so that escaping follows the one rule every other
 * writer follows. A `PILL_CHAR` with no pill at its place is dropped.
 */
export function fromSharedText(row: SharedRowText): string {
  const byPlace = new Map(row.pills.map((p) => [p.at, p]))
  const pieces: InlinePiece[] = []
  let run = ''
  const flush = () => {
    if (run !== '') pieces.push({ kind: 'text', text: run })
    run = ''
  }
  for (let i = 0; i < row.text.length; i++) {
    const ch = row.text.charAt(i)
    const pill = ch === PILL_CHAR ? byPlace.get(i) : undefined
    if (pill !== undefined) {
      flush()
      pieces.push({ kind: 'raw', text: formatOrgLink(pill.id, pill.label) })
    } else if (ch !== PILL_CHAR) {
      run += ch
    }
  }
  flush()
  return writeInline(pieces)
}

/** One piece of a Loro text's delta, as `toDelta()` gives it: some text, and the marks on it. */
export interface SharedDeltaPiece {
  insert?: string | undefined
  attributes?: Readonly<Record<string, unknown>> | undefined
}

/**
 * A Loro text's delta read as a shared row: each `PILL_CHAR` under a `pill`
 * mark (`{ id, label }`) is a mention. Each placeholder is read on its own,
 * since Loro gives two neighbouring pills with the same mark as one piece.
 */
export function sharedRowOfDelta(delta: readonly SharedDeltaPiece[]): SharedRowText {
  let text = ''
  const pills: SharedPill[] = []
  for (const item of delta) {
    if (item.insert === undefined) continue
    const mark = item.attributes?.['pill'] as { id?: unknown; label?: unknown } | undefined
    if (mark !== undefined && typeof mark.id === 'string' && typeof mark.label === 'string') {
      for (let i = 0; i < item.insert.length; i++) {
        if (item.insert.charAt(i) === PILL_CHAR) pills.push({ at: text.length + i, id: mark.id, label: mark.label })
      }
    }
    text += item.insert
  }
  return { text, pills }
}

/**
 * A caret as the shared text counts it, from where the screen counts it. A
 * pill is as long on screen as its label and 1 in the shared text. A caret
 * before a pill stays before it, and one inside it (or at its end) goes after
 * it. Clamped to the text.
 */
export function sharedOffset(row: SharedRowText, visible: number): number {
  const want = Math.max(0, visible)
  let shared = 0
  let shown = 0
  for (const pill of sortedPills(row)) {
    const gap = pill.at - shared
    if (want <= shown + gap) return shared + (want - shown)
    shown += gap
    shared = pill.at
    if (want < shown + pill.label.length) return shared + 1
    shown += pill.label.length
    shared += 1
  }
  return Math.min(row.text.length, shared + (want - shown))
}

/** A caret as the screen counts it, from where the shared text counts it: each pill before it counts as its label's length. Clamped to the text. */
export function visibleOffset(row: SharedRowText, shared: number): number {
  const at = Math.min(Math.max(0, shared), row.text.length)
  let shown = at
  for (const pill of row.pills) if (pill.at < at) shown += pill.label.length - 1
  return shown
}

function sortedPills(row: SharedRowText): SharedPill[] {
  return [...row.pills].sort((a, b) => a.at - b.at)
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
