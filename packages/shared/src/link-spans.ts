// The spans of a row's text that hold an address or a link, which an
// unlinked mention never lands in: a name inside one is no mention to offer,
// and "Link this" would splice a link into the middle of the address or of
// the outer link's label. One rule for the list that offers the mention
// (`getUnlinkedMentions`) and the splice that makes it (`linkUnlinkedMention`).
//
// A span is a `[[id:…]]` or `[[file:…]]` link, a web link (`[[https://…][label]]`
// or `[[https://…]]`), each whole with its label, or a bare address
// (`https://…`, `http://…`, `www.…`) up to the next space.
//
// A formula in a sentence, `{=…}` (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.2 and 2.3), is found here too, since its end depends on the links inside
// it and a link's on the formulas after it: the scanner the reader, the
// writer and the keeper share. `blankLinkSpans` blanks a formula whole, so
// no name is offered as a mention from inside one.

import { closingOfLabel } from './org-label.js'
import { readWebLinkAt } from './org-web-link.js'
import { present } from './present'

/** Where a bare address starts: a scheme or `www.`, with no letter or digit before it. */
const BARE = /(?:https?:\/\/|www\.)/iy
/** Punctuation that ends a sentence after an address, left out of it. */
const TRAILING = /[.,;:!?)\]}'"]+$/u
const WORD_CHAR = /[\p{L}\p{N}]/u

/** `[start, end)` of each span of `content` that holds an address or a link, in order. */
export function linkSpans(content: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  let i = 0
  while (i < content.length) {
    if (content.startsWith('[[', i)) {
      const end = linkEndAt(content, i)
      if (end !== null) {
        spans.push([i, end])
        i = end
        continue
      }
    } else {
      const end = bareEnd(content, i)
      if (end !== null) {
        spans.push([i, end])
        i = end
        continue
      }
    }
    i++
  }
  return spans
}

/** The end of the bare address starting at `i` (trailing punctuation left out), or null when none starts there. */
function bareEnd(content: string, i: number): number | null {
  if (content[i] !== 'h' && content[i] !== 'H' && content[i] !== 'w' && content[i] !== 'W') return null
  BARE.lastIndex = i
  if (!BARE.test(content) || (i !== 0 && WORD_CHAR.test(present(content[i - 1])))) return null
  let end = i
  while (end < content.length && !/[\s<>]/u.test(present(content[end]))) end++
  return i + content.slice(i, end).replace(TRAILING, '').length
}

/** The end of the id, file or web link starting at `i`, or null when none starts there. */
export function linkEndAt(content: string, i: number): number | null {
  const web = readWebLinkAt(content, i)
  if (web !== null) return web.end
  const head = content.startsWith('[[id:', i) ? 5 : content.startsWith('[[file:', i) ? 7 : 0
  if (head === 0) return null
  const mid = content.indexOf(']', i + head)
  if (mid < 0) return null
  if (content[mid + 1] === ']') return mid + 2 // a link with no label
  if (content[mid + 1] !== '[') return null
  // The label may hold links of its own: the closing `]]` is the outer one's.
  const close = closingOfLabel(content, mid + 2)
  return close < 0 ? null : close + 2
}

/** Past the string that opens at `i`, a `"` (a `""` inside it is a quote); -1 when it never closes. */
function stringEnd(content: string, i: number): number {
  let j = i + 1
  for (;;) {
    const quote = content.indexOf('"', j)
    if (quote < 0) return -1
    if (content[quote + 1] !== '"') return quote + 1
    j = quote + 2
  }
}

/** Past the link or the string that starts at `j`: -1 for a string that never closes, null when neither starts there. */
function pastAtom(content: string, j: number): number | null {
  const c = content[j]
  if (c === '[' && content[j + 1] === '[') return linkEndAt(content, j)
  return c === '"' ? stringEnd(content, j) : null
}

/**
 * The formula in a sentence that starts at `i` (FX5 2.2): `{=`, its body as
 * written, and the first `}` at brace depth 0 outside a link and outside a
 * string. Braces nest. Null when `content` holds no `{=` at `i`, or no such
 * `}` after it: the text is then plain text.
 */
export function readInlineFormulaAt(content: string, i: number): { end: number; body: string } | null {
  if (content[i] !== '{' || content[i + 1] !== '=') return null
  let depth = 0
  let j = i + 2
  while (j < content.length) {
    const past = pastAtom(content, j)
    if (past === -1) return null
    if (past !== null) {
      j = past
      continue
    }
    const c = content[j]
    if (c === '}' && depth === 0) return { end: j + 1, body: content.slice(i + 2, j) }
    if (c === '{') depth++
    else if (c === '}') depth--
    j++
  }
  return null
}

/**
 * `[start, end)` of each formula in a sentence `content` holds, in order
 * (FX5 2.3). The leftmost wins: a link that starts first keeps a `{=` in its
 * label as label text, and a formula that starts first holds its links.
 */
export function inlineFormulaSpans(content: string): Array<[number, number]> {
  if (!content.includes('{=')) return []
  const spans: Array<[number, number]> = []
  let i = 0
  while (i < content.length) {
    const c = content[i]
    const linkEnd = c === '[' && content[i + 1] === '[' ? linkEndAt(content, i) : null
    const end = linkEnd ?? (c === '{' ? (readInlineFormulaAt(content, i)?.end ?? null) : null)
    if (end === null) {
      i++
      continue
    }
    if (linkEnd === null) spans.push([i, end])
    i = end
  }
  return spans
}

/** `content` with every span of `linkSpans`, and every formula in a sentence, made spaces, so no word of it reads from inside one. */
export function blankLinkSpans(content: string): string {
  const spans = [...linkSpans(content), ...inlineFormulaSpans(content)].sort((a, b) => a[0] - b[0])
  if (spans.length === 0) return content
  let out = ''
  let at = 0
  for (const [start, end] of spans) {
    // A link inside a formula is blanked with it already.
    if (end <= at) continue
    const from = Math.max(start, at)
    out += content.slice(at, from) + ' '.repeat(end - from)
    at = end
  }
  return out + content.slice(at)
}
