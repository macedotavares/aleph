// Where a clipping's passage is on a page of the PDF (MD2b,
// docs/plans/media-figures.md): found by its text in the page's text layer,
// so a clipping keeps nothing but its passage and its place. The match is
// tolerant: the layer breaks lines where the page does, and a word broken
// by a hyphen across lines is one word in the passage, so whitespace and
// hyphens on either side count for nothing.

/** A run of characters that count for nothing between two of the passage's. */
const FILLER = '[\\s\\u00ad-]*'

function escape(c: string): string {
  return c.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&')
}

/** The passage's own characters, folded: whitespace and hyphens out, case down. */
function folded(passage: string): string[] {
  return Array.from(passage.toLowerCase()).filter(c => !/[\s­-]/u.test(c))
}

/**
 * The range of `text` the passage covers, `[start, end)`, or null when the
 * passage is not on this page. The whole passage is tried first, then its
 * first 48 and 24 characters, so a clipping whose quote was edited at its
 * end still finds its start.
 */
export function findPassage(text: string, passage: string): [number, number] | null {
  const chars = folded(passage)
  if (chars.length === 0) return null
  const haystack = text.toLowerCase()
  for (const length of [chars.length, 48, 24]) {
    if (length > chars.length) continue
    const pattern = chars.slice(0, length).map(escape).join(FILLER)
    let re: RegExp
    try {
      re = new RegExp(pattern, 'u')
    } catch {
      // why: a pattern the regex engine rejects matches nothing.
      return null
    }
    const m = re.exec(haystack)
    if (m !== null) return [m.index, m.index + m[0].length]
  }
  return null
}
