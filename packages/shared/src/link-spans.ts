// The spans of a row's text that hold an address or a link, which an
// unlinked mention never lands in: a name inside one is no mention to offer,
// and "Link this" would splice a link into the middle of the address or of
// the outer link's label. One rule for the list that offers the mention
// (`getUnlinkedMentions`) and the splice that makes it (`linkUnlinkedMention`).
//
// A span is a `[[id:…]]` or `[[file:…]]` link, a web link (`[[https://…][label]]`
// or `[[https://…]]`), each whole with its label, or a bare address
// (`https://…`, `http://…`, `www.…`) up to the next space.

import { readWebLinkAt } from './org-web-link.js'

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
      const end = org(content, i)
      if (end !== null) {
        spans.push([i, end])
        i = end
        continue
      }
    } else if (content[i] === 'h' || content[i] === 'H' || content[i] === 'w' || content[i] === 'W') {
      BARE.lastIndex = i
      if (BARE.test(content) && (i === 0 || !WORD_CHAR.test(content[i - 1]!))) {
        let end = i
        while (end < content.length && !/[\s<>]/u.test(content[end]!)) end++
        end = i + content.slice(i, end).replace(TRAILING, '').length
        spans.push([i, end])
        i = end
        continue
      }
    }
    i++
  }
  return spans
}

/** The end of the id, file or web link starting at `i`, or null when none starts there. */
function org(content: string, i: number): number | null {
  const web = readWebLinkAt(content, i)
  if (web !== null) return web.end
  const head = content.startsWith('[[id:', i) ? 5 : content.startsWith('[[file:', i) ? 7 : 0
  if (head === 0) return null
  const mid = content.indexOf(']', i + head)
  if (mid < 0) return null
  if (content[mid + 1] === ']') return mid + 2 // a link with no label
  if (content[mid + 1] !== '[') return null
  // The label may hold links of its own: the closing `]]` is the outer one's.
  let depth = 1
  let j = mid + 2
  while (j < content.length) {
    if (content.startsWith('[[id:', j) || content.startsWith('[[file:', j)) {
      depth++
      j += 5
    } else if (content[j] === ']' && content[j + 1] === ']') {
      if (depth === 1) return j + 2
      depth--
      j += 2
    } else j++
  }
  return null
}

/** `content` with every span of `linkSpans` made spaces, so no word of it reads from inside one. */
export function blankLinkSpans(content: string): string {
  const spans = linkSpans(content)
  if (spans.length === 0) return content
  let out = ''
  let at = 0
  for (const [start, end] of spans) {
    out += content.slice(at, start) + ' '.repeat(end - start)
    at = end
  }
  return out + content.slice(at)
}
