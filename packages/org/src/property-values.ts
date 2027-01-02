// Drawer-value micro-syntax: the two scanners that read what is inside a
// property drawer's value string.
//
// A drawer value is a raw string per the org spec, so links inside one are
// never part of any org AST. Aleph parses them itself, and these are the two
// places it does so.
//
// UNLIKE `walkLink` in links.ts, these can use plain string operations. Their
// offsets are computed by `indexOf` and consumed by `slice` within the SAME
// string, so byte counts and UTF-16 unit counts describe the same span and
// stay self-consistent. `walkLink` cannot, because it hands offsets across a
// recursive boundary into a byte slice.

import { flattenOrgLabel, unescapeOrgLabel } from './links.js'
import { PRIVATE_NODE_LABEL, present, wordsAsText } from '@aleph/shared'

/** Every `[[id:uuid][label]]` in `s`, as (uuid, label) pairs. */
export function extractInlineLinks(s: string): Array<[string, string]> {
  return linksAsWritten(s).map(([uuid, label]) => [uuid, unescapeOrgLabel(label)])
}

/**
 * The same, each label as the text of a node named after it: its words,
 * written so that they read as the label reads (`wordsAsText`). A label whose
 * characters only look like markup keeps them, and one typed `a *bold* word`
 * gives its words (backlog #1860).
 *
 * A link that reads "private node" names none: someone else keeps that node
 * to themselves, and its words say so (backlog #2436). Every path that makes
 * an empty node for a link reads the names here, and one made under that id
 * would turn the node away if its author shared it later.
 */
export function linkedNames(s: string): Array<[string, string]> {
  return linksAsWritten(s).flatMap(([uuid, label]) => (label === PRIVATE_NODE_LABEL ? [] : [[uuid, wordsAsText(flattenOrgLabel(label))]]))
}

/** Every link's uuid and its label as it stands between `][` and `]]`. */
function linksAsWritten(s: string): Array<[string, string]> {
  const out: Array<[string, string]> = []
  let rest = s
  for (;;) {
    const start = rest.indexOf('[[id:')
    if (start === -1) break
    const afterPrefix = rest.slice(start + 5)
    const closeUuid = afterPrefix.indexOf(']')
    if (closeUuid === -1) break
    const uuid = afterPrefix.slice(0, closeUuid)
    const afterUuid = afterPrefix.slice(closeUuid + 1)
    if (!afterUuid.startsWith('[')) {
      // Malformed: advance past the uuid rather than past the prefix. This
      // asymmetry is deliberate and differs from the other two scanners.
      rest = afterUuid
      continue
    }
    const labelPart = afterUuid.slice(1)
    const closeLabel = closingOf(labelPart)
    if (closeLabel === -1) break
    out.push([uuid, labelPart.slice(0, closeLabel)])
    rest = labelPart.slice(closeLabel + 2)
  }
  return out
}

/**
 * Split a drawer value into (displayText, refBlockId) pairs.
 *
 * A line that is nothing but links, separated by spaces, is a list of
 * references: Aleph writes one per line (`:key+:` for the later ones), and
 * one typed in Emacs may hold several. Anything else on the line makes it one
 * value, whole: free text,
 * or text holding pills ("Directed by [[id:X][Chen Ka-wing]]"), the same rule
 * that tells a clone heading from a heading that mentions a block. The line
 * is returned as written; the caller strips the links for its label.
 *
 * A whole-line value yields `[text, null]`; the caller manufactures a backing
 * block so a stored row always has a ref.
 */
export function parsePropertyValues(raw: string): Array<[string, string | null]> {
  const s = raw.trim()
  if (s === '') return []
  return linkList(s) ?? [[s, null]]
}

/** `s` as the links it is made of, or null when anything else is on the line. */
function linkList(s: string): Array<[string, string]> | null {
  const out: Array<[string, string]> = []
  let i = 0
  while (i < s.length) {
    if (!s.startsWith('[[id:', i)) return null
    const closeUuid = s.indexOf(']', i + 5)
    if (closeUuid === -1 || s[closeUuid + 1] !== '[') return null
    const labelPart = s.slice(closeUuid + 2)
    const closeLabel = closingOf(labelPart)
    if (closeLabel === -1) return null
    out.push([unescapeOrgLabel(labelPart.slice(0, closeLabel)), s.slice(i + 5, closeUuid)])
    i = closeUuid + 2 + closeLabel + 2
    while (i < s.length && /\s/u.test(present(s[i]))) i += 1
  }
  return out
}

/** Where a link's label ends: at its closing `]]`, the way Org and `walkLink` read it. -1 when it never closes. */
function closingOf(labelPart: string): number {
  return labelPart.indexOf(']]')
}
