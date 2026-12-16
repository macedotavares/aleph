// The `#` and `@` triggers that open the tag and mention menus while typing.
//
// A trigger opens a menu only where a word starts: at the start of the text
// or after whitespace. A `#` inside a URL's fragment or an `@` inside an
// email address is text, and the menus used to open on both and reopen at
// every keystroke after them (TASKS.md, 2026-09-29). A tag name holds no
// whitespace, so the tag menu closes at the first space after `#`; a
// mention's query may span words ("@Ana Martins"), so it stays open.
//
// A `/` opens the row's actions (K1, docs/plans/command-palette.md) where a
// word starts too, so `a/b`, `9/10` and a URL stay text; its query may span
// words ("turn into"), but not a second `/`: `/etc/hosts` is a path.
//
// In a formula no menu opens (FX3, docs/plans/fx3-picking-and-pointing.md
// 2.1): `/` divides, and `@` belongs to the formula picker, which finds it
// with `formulaAtQuery`; so does a `#` where a tag fits (#1576), which the
// picker answers with the tags alone.

import { deleteTagQuery, getCursorOffset, holdCaretBesideIsland, setCursorAt } from './editor-dom.js'
import { present } from '@aleph/shared'

export interface TriggerQuery {
  kind: 'tag' | 'mention' | 'slash'
  /** Where the trigger character sits in the text. */
  index: number
  /** The text between the trigger and the caret. */
  query: string
  /** Whether the trigger starts a word: `#` alone can sit inside one (`C#`). */
  wordStart: boolean
}

function startsWord(text: string, index: number, boundaries: ReadonlySet<number>): boolean {
  return index === 0 || boundaries.has(index) || /\s/u.test(present(text[index - 1]))
}

/**
 * Whether the `#` at `index` opens the tag menu. Where a word starts, as
 * ever; inside a word too (your answer, 2026-10-08: `C#` opens it until the
 * space closes it), except in a URL or a path, where the word before it
 * holds a `/` or a `:`, and before a digit (`issue#42`), which stays text.
 */
function opensTag(text: string, index: number, boundaries: ReadonlySet<number>): boolean {
  if (startsWord(text, index, boundaries)) return true
  let start = index
  while (start > 0 && !boundaries.has(start) && !/\s/u.test(present(text[start - 1]))) start--
  const word = text.slice(start, index)
  if (word.includes('/') || word.includes(':')) return false
  const next = text[index + 1]
  return next === undefined || !/\d/u.test(next)
}

const NO_BOUNDARIES: ReadonlySet<number> = new Set()

/** Where the last `mark` in `text` that `opens` stands, or -1. */
function lastOpening(
  text: string,
  mark: string,
  boundaries: ReadonlySet<number>,
  opens: (text: string, index: number, boundaries: ReadonlySet<number>) => boolean,
): number {
  let at = text.lastIndexOf(mark)
  while (at !== -1 && !opens(text, at, boundaries)) at = text.lastIndexOf(mark, at - 1)
  return at
}

/**
 * The trigger the caret is typing after, if any: the nearest `@` before the
 * caret that starts a word, or the nearest `#` that opens the tag menu
 * (`opensTag`), `#` only while its query has no whitespace. `boundaries`
 * are further word starts in the text: where a pill or a link ends
 * (`elementEndOffsets`), since a `#` typed right after a pill is a new word
 * though the pill's label precedes it. `formula`: the text is a formula's,
 * where no menu opens.
 */
export function findTriggerQuery(text: string, cursor: number, boundaries: ReadonlySet<number> = NO_BOUNDARIES, formula = false): TriggerQuery | null {
  if (formula) return null
  const before = text.slice(0, cursor)
  const hashIdx = lastOpening(before, '#', boundaries, opensTag)
  const atIdx = lastOpening(before, '@', boundaries, startsWord)
  const slashIdx = lastOpening(before, '/', boundaries, startsWord)
  if (slashIdx !== -1 && slashIdx > atIdx && slashIdx > hashIdx) {
    const query = before.slice(slashIdx + 1)
    if (query.includes('/') || /^\s/u.test(query)) return null
    return { kind: 'slash', index: slashIdx, query, wordStart: true }
  }
  if (hashIdx !== -1 && hashIdx > atIdx) {
    const query = before.slice(hashIdx + 1)
    if (/\s/u.test(query)) return null
    return { kind: 'tag', index: hashIdx, query, wordStart: startsWord(before, hashIdx, boundaries) }
  }
  if (atIdx !== -1) return { kind: 'mention', index: atIdx, query: before.slice(atIdx + 1), wordStart: true }
  return null
}

/** What an `@` typed in a formula asks the picker for: where the `@` stands and what follows it, up to the caret. */
export interface FormulaAtQuery {
  index: number
  query: string
  /** Typed after a `#`: the tags alone (#1576). */
  tags?: true
}

/** Characters an `@`'s query in a formula never holds: past one, the `@` is done. */
const FORMULA_AT_ENDS = /[();"[\]]/u

/**
 * The `@` the caret is typing after in a formula's canonical text (FX3 2.1):
 * the last `@` before the caret that follows anything but a letter or a digit
 * (`=SUM(@`, `*@`; `a@b` is text), with no `( ) ; " [ ]` and no `separator`
 * between it and the caret. Its query may span words, as the mention menu's.
 * A link in the text is its `[[…]]`, so an `@` right after one follows `]`.
 */
export function formulaAtQuery(text: string, caret: number, separator: ';' | ',', mark: '@' | '#' = '@'): FormulaAtQuery | null {
  const before = text.slice(0, caret)
  const index = lastOpening(before, mark, NO_BOUNDARIES, (t, i) => i === 0 || !/[\p{L}\p{N}]/u.test(present(t[i - 1])))
  if (index === -1) return null
  const query = before.slice(index + 1)
  if (FORMULA_AT_ENDS.test(query) || query.includes(separator)) return null
  return mark === '#' ? { index, query, tags: true } : { index, query }
}

/**
 * The tag menu's first highlight. Nothing typed after a `#` inside a word
 * (`C#`, `row#`): none, so the menu shows no pick and Enter stays the row's;
 * otherwise the first result (your answer, 2026-11-22).
 */
export function firstTagIndex(results: number, query: string | null, wordStart: boolean): number {
  if (results === 0) return -1
  return query !== null && query.trim() === '' && !wordStart ? -1 : 0
}

/**
 * Whether Enter takes the tag menu's pick. Something typed: always (the
 * highlighted tag, or the typed name made). Nothing typed: only a tag
 * highlighted, as a `#` at a word start shows one and one inside a word
 * shows none until ↓ (your answer, 2026-11-22; Enter on any empty query was
 * the row's from 2026-10-08).
 */
export function enterTakesTag(query: string, selected: number): boolean {
  return query.trim() !== '' || selected >= 0
}

/**
 * Takes a menu's typed query (`#tag`, `/action`) out of the editor once the
 * menu picks: the query was never text. The caret lands where it began,
 * shown beside a pill or a link there. False when no query is open (`anchor`
 * is -1), for the row editor and the hoisted title.
 */
export function takeOutQuery(el: HTMLElement, anchor: number): boolean {
  if (anchor === -1) return false
  setCursorAt(el, deleteTagQuery(el, anchor, getCursorOffset(el)))
  holdCaretBesideIsland(el)
  return true
}
