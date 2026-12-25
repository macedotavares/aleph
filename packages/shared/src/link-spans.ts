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
//
// A reader that fails at one place of a text answers for the places after it
// from what it has read once (`text-scan.ts`, `formulaCloses`), so a long run
// of openers that never close costs its length (#2022).

import { webLinkBounds } from './org-web-link.js'
import { present } from './present'
import { LinkScan } from './text-scan.js'

/** Where a bare address starts: a scheme or `www.`, with no letter or digit before it. */
const BARE = /(?:https?:\/\/|www\.)/iy
/** Punctuation that ends a sentence after an address, left out of it. */
const TRAILING = /[.,;:!?)\]}'"]/u
const WORD_CHAR = /[\p{L}\p{N}]/u

/** `[start, end)` of each span of `content` that holds an address or a link, in order. */
export function linkSpans(content: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  const scan = new LinkScan(content)
  let i = 0
  while (i < content.length) {
    if (content.startsWith('[[', i)) {
      const end = linkEndAt(content, i, scan)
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
  // Back from the end a character at a time: a `+$` pattern is tried at each place of a long run of punctuation (#2022).
  while (end > i && TRAILING.test(present(content[end - 1]))) end--
  return end
}

/** The end of the id, file or web link starting at `i`, or null when none starts there. A caller asking at many places of one text hands in one `LinkScan` of it. */
export function linkEndAt(content: string, i: number, scan: LinkScan = new LinkScan(content)): number | null {
  const web = webLinkBounds(content, i, scan)
  if (web !== null) return web.end
  const head = content.startsWith('[[id:', i) ? 5 : content.startsWith('[[file:', i) ? 7 : 0
  if (head === 0) return null
  const mid = scan.bracket(i + head)
  if (mid < 0) return null
  if (content[mid + 1] === ']') return mid + 2 // a link with no label
  if (content[mid + 1] !== '[') return null
  // The label may hold links of its own: the closing `]]` is the outer one's.
  const close = scan.labelClose(mid + 2)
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

/** `stringEnd` for every `"` of one text, read once from its end. */
function stringEnds(content: string): (i: number) => number {
  // At each place, past the first quote from there that is not doubled.
  const past = new Int32Array(content.length + 2).fill(-1)
  const at = (j: number): number => past[j] ?? -1
  for (let j = content.length - 1; j >= 0; j--) {
    if (content[j] !== '"') past[j] = at(j + 1)
    else past[j] = content[j + 1] === '"' ? at(j + 2) : j + 1
  }
  return (i) => at(i + 1)
}

/** Past the link or the string that starts at `j`: -1 for a string that never closes, null when neither starts there. */
function pastAtom(content: string, j: number, scan: LinkScan, pastString: (i: number) => number): number | null {
  const c = content[j]
  if (c === '[' && content[j + 1] === '[') return linkEndAt(content, j, scan)
  return c === '"' ? pastString(j) : null
}

/** The `}` the formula walk from `from` ends at: the first at brace depth 0 outside a link and outside a string; -1 when none. */
function formulaCloseAt(content: string, from: number, scan: LinkScan): number {
  const pastString = (i: number) => stringEnd(content, i)
  let depth = 0
  let j = from
  while (j < content.length) {
    const past = pastAtom(content, j, scan, pastString)
    if (past === -1) return -1
    if (past !== null) {
      j = past
      continue
    }
    const c = content[j]
    if (c === '}' && depth === 0) return j
    if (c === '{') depth++
    else if (c === '}') depth--
    j++
  }
  return -1
}

/**
 * The formula in a sentence that starts at `i` (FX5 2.2): `{=`, its body as
 * written, and the first `}` at brace depth 0 outside a link and outside a
 * string. Braces nest. Null when `content` holds no `{=` at `i`, or no such
 * `}` after it: the text is then plain text.
 */
export function readInlineFormulaAt(content: string, i: number): { end: number; body: string } | null {
  if (content[i] !== '{' || content[i + 1] !== '=') return null
  const close = formulaCloseAt(content, i + 2, new LinkScan(content))
  return close < 0 ? null : { end: close + 1, body: content.slice(i + 2, close) }
}

/**
 * For every place of `content`, what `formulaCloseAt` gives from it, read once
 * from the end, so asking at each `{=` of a long text walks it once (#2022).
 */
function formulaCloses(content: string, scan: LinkScan): (j: number) => number {
  const closes = new Int32Array(content.length + 1).fill(-1)
  const at = (j: number): number => closes[j] ?? -1
  const pastString = stringEnds(content)
  for (let j = content.length - 1; j >= 0; j--) {
    const past = pastAtom(content, j, scan, pastString)
    const c = content[j]
    if (past !== null) closes[j] = past < 0 ? -1 : at(past)
    else if (c === '}') closes[j] = j
    else if (c === '{') {
      // A brace inside: the walk goes on past the one that closes it.
      const inner = at(j + 1)
      closes[j] = inner < 0 ? -1 : at(inner + 1)
    } else closes[j] = at(j + 1)
  }
  return at
}

/**
 * `[start, end)` of each formula in a sentence `content` holds, in order
 * (FX5 2.3). The leftmost wins: a link that starts first keeps a `{=` in its
 * label as label text, and a formula that starts first holds its links.
 */
export function inlineFormulaSpans(content: string): Array<[number, number]> {
  if (!content.includes('{=')) return []
  const spans: Array<[number, number]> = []
  const scan = new LinkScan(content)
  // A formula that closes is stepped over, so its walk is read once. After one that never closes, every place's answer is kept.
  let kept: ((from: number) => number) | null = null
  const closeFrom = (from: number): number => {
    if (kept !== null) return kept(from)
    const close = formulaCloseAt(content, from, scan)
    if (close < 0) kept = formulaCloses(content, scan)
    return close
  }
  let i = 0
  while (i < content.length) {
    const c = content[i]
    const linkEnd = c === '[' && content[i + 1] === '[' ? linkEndAt(content, i, scan) : null
    const close = linkEnd === null && c === '{' && content[i + 1] === '=' ? closeFrom(i + 2) : -1
    const end = linkEnd ?? (close < 0 ? null : close + 1)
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
