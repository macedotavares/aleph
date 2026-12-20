// The key of a cell a property's formula works out for one node (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.12): the node's id and the
// definition's, joined by a space. A key travels in the change set's
// `formulas` beside formula ids, and the window holds it as it holds an id.
// An id never holds a space, so the two can't be mistaken. It holds no colon
// either: the key of a list read from the graph (`refs:<id> <def>`, FX6,
// `sources.ts`) and of a list's column (`list:<list> <def>`, the keeper's)
// hold a space too, and neither is a cell's.
//
// A formula in a sentence has a cell too (FX5,
// docs/plans/fx5-formulas-in-a-sentence.md 2.12), keyed by its row and a hash
// of its body: `<row>=<hash>`. The key holds no space, so `cellKeyParts`
// answers null for it, and an id holds no `=`.

import { bareInlineBody } from './inline.js'

/** The key of the cell `def`'s formula works out for `holder`. */
export function formulaCellKey(holder: string, def: string): string {
  return `${holder} ${def}`
}

/** A cell key's node and definition; null for a formula's id, which holds no space, and for a list's key or a column's, which hold a colon. */
export function cellKeyParts(key: string): { readonly holder: string; readonly def: string } | null {
  const at = key.indexOf(' ')
  if (at <= 0 || at === key.length - 1 || key.includes(':') || key.includes(' ', at + 1)) return null
  return { holder: key.slice(0, at), def: key.slice(at + 1) }
}

/** FNV-1a over a text's UTF-16 code units, as a signed 32-bit number; `basis` starts a second pass from the first's result. */
export function fnv1a32(text: string, basis = 0x811c9dc5): number {
  let h = basis
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h | 0
}

/** How many characters an inline key's hash holds: two 32-bit passes, each seven digits in base 36. */
const HASH_LENGTH = 14

const base36 = (n: number): string => (n >>> 0).toString(36).padStart(HASH_LENGTH / 2, '0')

/**
 * The key of the cell a formula in `block`'s text has (FX5 2.12): the row's
 * id, `=`, and a hash of the body without its escapes and its links' labels
 * (`bareInlineBody`). It stays the same when another formula is typed before
 * it and when a linked node is renamed; two equal bodies in one row share it.
 */
export function inlineCellKey(block: string, body: string): string {
  const bare = bareInlineBody(body)
  const h1 = fnv1a32(bare)
  // Joined, so the key is one string of its own: a keeper holds one for every cell.
  return [block, '=', base36(h1), base36(fnv1a32(bare, h1))].join('')
}

/** An inline key's row and hash; null for a formula's id and for a property cell's key, which holds a space. */
export function inlineKeyParts(key: string): { readonly block: string; readonly hash: string } | null {
  const at = key.length - HASH_LENGTH - 1
  if (at <= 0 || key[at] !== '=' || key.includes(' ')) return null
  return { block: key.slice(0, at), hash: key.slice(at + 1) }
}
