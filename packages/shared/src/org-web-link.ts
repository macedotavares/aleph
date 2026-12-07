// A web link in a heading's text, in Org's own form, which Emacs opens:
// `[[https://…][label]]`, or `[[https://…]]`, which reads as its address.
//
// The address is escaped as Org escapes a link's target (`org-link-escape`):
// a backslash before each bracket, and any backslashes just before a bracket
// or at the end doubled. The label is escaped as every label is
// (`escapeOrgLabel`), and ends at its first `]]`, as Org reads it.

import { escapeOrgLabel, unescapeOrgLabel } from './org-label.js'
import { present } from './present'

/** The schemes a web link starts with: the ones a click can open. */
const SCHEMES = ['https://', 'http://']

export interface WebLinkMatch {
  /** The address, unescaped. */
  href: string
  /** The label, unescaped, or null for a link written as its address alone. */
  label: string | null
  /** Where the link ends in the text, past its closing `]]`. */
  end: number
}

/** `href` as it goes between `[[` and `]`. */
export function escapeLinkTarget(href: string): string {
  return href.replace(/(\\*)([[\]]|$)/gu, (_, bs: string, br: string) => bs + bs + (br === '' ? '' : '\\') + br)
}

/** The address `escapeLinkTarget` was given. */
export function unescapeLinkTarget(target: string): string {
  return target.replace(/(\\+)(?=[[\]]|$)/gu, (bs: string) => '\\'.repeat(Math.floor(bs.length / 2)))
}

/** The web link starting at `i` in `s`, or null when there is none there. */
export function readWebLinkAt(s: string, i: number): WebLinkMatch | null {
  if (s[i] !== '[' || s[i + 1] !== '[') return null
  const start = i + 2
  const scheme = SCHEMES.find(sc => s.startsWith(sc, start))
  if (scheme === undefined) return null
  // The address ends at the first bracket no backslash escapes.
  let j = start + scheme.length
  let slashes = 0
  for (; j < s.length; j++) {
    const c = present(s[j])
    if (c === '\n') return null
    if (c === '\\') {
      slashes++
      continue
    }
    if ((c === ']' || c === '[') && slashes % 2 === 0) break
    slashes = 0
  }
  if (s[j] !== ']' || j === start + scheme.length) return null
  const href = unescapeLinkTarget(s.slice(start, j))
  if (s[j + 1] === ']') return { href, label: null, end: j + 2 }
  if (s[j + 1] !== '[') return null
  const close = s.indexOf(']]', j + 2)
  if (close < 0) return null
  const label = s.slice(j + 2, close)
  if (label.includes('\n')) return null
  return { href, label: unescapeOrgLabel(label), end: close + 2 }
}

/**
 * A web link as written: `[[href][label]]`, or `[[href]]` when the label is
 * the address itself or empty, as Org writes a link with no description.
 */
export function formatOrgWebLink(href: string, label: string): string {
  const target = escapeLinkTarget(href)
  return label === '' || label === href ? `[[${target}]]` : `[[${target}][${escapeOrgLabel(label)}]]`
}
