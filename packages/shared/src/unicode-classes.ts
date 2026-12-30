// The character classes the formats judge a person's text by, built from
// Unicode 17.0's tables (`unicode-17.ts`) and never from the engine, so every
// reader judges the same text the same way: a name on a profile card
// (`published-format.ts`) and the title in an invitation (`inbox-format.ts`).
// Each is the body of a character class, for a regular expression with the
// `u` flag. The package's main entry exports none of them.

import { CONTROL, FORMAT, LINE_SEPARATOR, PARAGRAPH_SEPARATOR, WHITE_SPACE } from './unicode-17.js'

/** A table's ranges as the body of a character class, for a regular expression with the `u` flag. */
export const classOf = (ranges: string): string =>
  ranges
    .trim()
    .split(/\s+/)
    .map((range) =>
      range
        .split('-')
        .map((hex) => `\\u{${hex}}`)
        .join('-'),
    )
    .join('')

/** White space by Unicode's own list. */
export const WHITE = classOf(WHITE_SPACE)
/** Control and format characters, and the line and paragraph separators. */
export const NOT_SHOWN = [CONTROL, FORMAT, LINE_SEPARATOR, PARAGRAPH_SEPARATOR].map(classOf).join('')
/** The zero-width non-joiner and joiner: format characters that emoji and some scripts need. */
export const JOINERS = '\\u200C\\u200D'
