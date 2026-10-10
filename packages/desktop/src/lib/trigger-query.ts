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

export interface TriggerQuery {
  kind: 'tag' | 'mention' | 'slash'
  /** Where the trigger character sits in the text. */
  index: number
  /** The text between the trigger and the caret. */
  query: string
}

function startsWord(text: string, index: number, boundaries: ReadonlySet<number>): boolean {
  return index === 0 || boundaries.has(index) || /\s/u.test(text[index - 1]!)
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
  while (start > 0 && !boundaries.has(start) && !/\s/u.test(text[start - 1]!)) start--
  const word = text.slice(start, index)
  if (word.includes('/') || word.includes(':')) return false
  const next = text[index + 1]
  return next === undefined || !/\d/u.test(next)
}

const NO_BOUNDARIES: ReadonlySet<number> = new Set()

/**
 * The trigger the caret is typing after, if any: the nearest `@` before the
 * caret that starts a word, or the nearest `#` that opens the tag menu
 * (`opensTag`), `#` only while its query has no whitespace. `boundaries`
 * are further word starts in the text: where a pill or a link ends
 * (`elementEndOffsets`), since a `#` typed right after a pill is a new word
 * though the pill's label precedes it.
 */
export function findTriggerQuery(
  text: string,
  cursor: number,
  boundaries: ReadonlySet<number> = NO_BOUNDARIES,
): TriggerQuery | null {
  const before = text.slice(0, cursor)
  let hashIdx = before.lastIndexOf('#')
  while (hashIdx !== -1 && !opensTag(before, hashIdx, boundaries)) hashIdx = before.lastIndexOf('#', hashIdx - 1)
  let atIdx = before.lastIndexOf('@')
  while (atIdx !== -1 && !startsWord(before, atIdx, boundaries)) atIdx = before.lastIndexOf('@', atIdx - 1)
  let slashIdx = before.lastIndexOf('/')
  while (slashIdx !== -1 && !startsWord(before, slashIdx, boundaries)) slashIdx = before.lastIndexOf('/', slashIdx - 1)
  if (slashIdx !== -1 && slashIdx > atIdx && slashIdx > hashIdx) {
    const query = before.slice(slashIdx + 1)
    if (query.includes('/') || /^\s/u.test(query)) return null
    return { kind: 'slash', index: slashIdx, query }
  }
  if (hashIdx !== -1 && hashIdx > atIdx) {
    const query = before.slice(hashIdx + 1)
    if (/\s/u.test(query)) return null
    return { kind: 'tag', index: hashIdx, query }
  }
  if (atIdx !== -1) return { kind: 'mention', index: atIdx, query: before.slice(atIdx + 1) }
  return null
}
