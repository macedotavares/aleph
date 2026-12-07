import { phraseRanges, present } from '@aleph/shared'

// Where a result's one line starts so its match shows (Cmd+F; your Inbox,
// 2026-10-27, "the first result contains the exact string i searched for,
// but it is nowhere to be seen"). A line is cut at the box's edge, and a
// long row's match can lie past the cut: the line then starts a few words
// before it, after "…", as a search engine's snippet does.

/**
 * About this many characters fit a result's line in Cmd+F's box at its
 * narrowest: a match ending inside them shows as the row starts.
 */
const LINE = 60

/** About this many characters of what leads to the match come before it. */
const BEFORE = 16

/**
 * Where `text`'s line starts for `query`: before the query found whole,
 * else before the first of `ranges` (the words it shares), at a word's
 * start; 0 when that match ends inside the line, or `text` holds none.
 */
export function matchLineStart(text: string, query: string, ranges: ReadonlyArray<readonly [number, number]>): number {
  const match = phraseRanges(text, query)[0] ?? ranges[0]
  if (match === undefined || match[1] <= LINE) return 0
  const anchor = match[0]
  // A word's start a little before it: back to the nearest space, or on to
  // the next one within a long word, or the match itself.
  const from = anchor - BEFORE
  // A match that starts in the line's first words shows from the row's start.
  if (from <= 0) return 0
  for (let at = from; at >= anchor - 2 * BEFORE && at > 0; at--) if (/\s/u.test(present(text[at - 1]))) return at
  for (let at = from + 1; at < anchor; at++) if (/\s/u.test(present(text[at - 1]))) return at
  return anchor
}
