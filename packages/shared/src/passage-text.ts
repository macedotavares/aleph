// A passage selected in a PDF, as a clipping keeps it (MD2,
// docs/plans/media-figures.md): one paragraph on one line. The viewer's text
// layer hands the selection over with a line break at each of the page's
// line ends, and a word broken by a hyphen across two of them.

/** A hyphen at a line's end, the next line going on in lowercase: one word. */
const BROKEN_WORD = /(\p{L})-\s*\n\s*(\p{Ll})/gu

/**
 * The selection's lines joined with spaces, a word hyphenated across a line
 * end mended, runs of spaces collapsed, the ends trimmed. Empty when nothing
 * is left.
 */
export function passageText(raw: string): string {
  return raw
    .replace(/\r\n?/gu, '\n')
    .replace(BROKEN_WORD, '$1$2')
    .replace(/\s*\n\s*/gu, ' ')
    .replace(/[ \t\u00a0]+/gu, ' ')
    .trim()
}
