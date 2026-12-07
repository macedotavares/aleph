// Property-name slugification and drawer-key resolution.
//
// Byte-for-byte behaviour matters here: these keys are what appear in the org
// file, so a divergence rewrites every affected line on the next save and can
// detach values from their definitions.
//
// See docs/plans/a1-org-spec/write-path.md and compat-and-edges.md.

import { ORG_PROPERTY_KEYS, RESERVED_KEYS } from './types.js'
import { present } from '@aleph/shared'

/** Aleph's own drawer keys and the keys Org gives a meaning, upper-case. */
const RESERVED_NAMES: ReadonlySet<string> = new Set([...RESERVED_KEYS, ...ORG_PROPERTY_KEYS])

// Rust's `char::is_ascii_punctuation`: ASCII 0x21-0x2F, 0x3A-0x40, 0x5B-0x60,
// 0x7B-0x7E. Enumerated rather than approximated with a regex class.
function isAsciiPunctuation(c: string): boolean {
  const n = c.charCodeAt(0)
  return (
    (n >= 0x21 && n <= 0x2f) ||
    (n >= 0x3a && n <= 0x40) ||
    (n >= 0x5b && n <= 0x60) ||
    (n >= 0x7b && n <= 0x7e)
  )
}

function isAsciiAlphanumeric(c: string): boolean {
  const n = c.charCodeAt(0)
  return (n >= 0x30 && n <= 0x39) || (n >= 0x41 && n <= 0x5a) || (n >= 0x61 && n <= 0x7a)
}

function isAscii(c: string): boolean {
  return c.charCodeAt(0) <= 0x7f
}

/**
 * Lowercase, collapse separator runs to ONE underscore, drop trailing
 * underscores, and never emit a leading one. Returns null when nothing
 * survives (e.g. a name that is purely non-ASCII), in which case the caller
 * falls back to the `prop@<uuid>` drawer key.
 *
 * "Label A" -> label_a   "foo / bar" -> foo_bar   "Phone #" -> phone
 * Per-character replacement instead of run-collapsing gives foo___bar and
 * phone_, which then fail the plain-slug lookup.
 */
export function slugifyPropertyName(name: string): string | null {
  let out = ''
  let prevUnderscore = false
  // Iterate by code point, matching Rust's `chars()`.
  for (const ch of name.trim()) {
    // `to_ascii_lowercase` leaves non-ASCII unchanged.
    const c = isAscii(ch) ? ch.toLowerCase() : ch
    if (isAsciiAlphanumeric(c) || c === '-') {
      out += c
      prevUnderscore = false
    } else if (c === '_' || /\s/u.test(c) || (isAscii(c) && isAsciiPunctuation(c)) || !isAscii(c)) {
      if (!prevUnderscore && out.length > 0) {
        out += '_'
        prevUnderscore = true
      }
    }
    // Anything else (e.g. an ASCII control character) is dropped entirely
    // without becoming a separator.
  }
  while (out.endsWith('_')) out = out.slice(0, -1)
  return out.length === 0 ? null : out
}

/**
 * The drawer key written for a property definition.
 *  - unique slug            -> the plain slug
 *  - slug shared by several -> `slug@<the shortest start of the definition id,
 *    8 chars or more, that no other id of the slug starts with>`: a UUIDv7
 *    starts with its time, so two made within a minute share their first 8
 *    (EA13d)
 *  - slug that is a reserved name, in any case -> the same `slug@…` form:
 *    Aleph's own keys and the keys Org gives a meaning (`ORG_PROPERTY_KEYS`),
 *    which Org compares without case, so `:priority:` would read in Emacs as
 *    Org's PRIORITY (emacs-org-file.md, change 7)
 *  - unslugifiable name     -> `prop@<full definition id>`
 */
export function propertyDrawerKey(
  defId: string,
  name: string,
  slugIndex: Map<string, string[]>,
): string {
  const slug = slugifyPropertyName(name)
  if (slug === null) return `prop@${defId}`
  const holders = slugIndex.get(slug) ?? []
  if (holders.length > 1 || RESERVED_NAMES.has(slug.toUpperCase())) {
    let length = 8
    for (const other of holders) {
      if (other === defId) continue
      let shared = 0
      while (shared < defId.length && defId[shared] === other[shared]) shared++
      length = Math.max(length, shared + 1)
    }
    return `${slug}@${defId.slice(0, length)}`
  }
  return slug
}

/** slug -> every definition id that slugifies to it, so collisions are known. */
export function buildPropertySlugIndex(
  defs: Array<{ id: string; name: string }>,
): Map<string, string[]> {
  const index = new Map<string, string[]>()
  for (const d of defs) {
    const slug = slugifyPropertyName(d.name)
    if (slug === null) continue
    const list = index.get(slug)
    if (list) list.push(d.id)
    else index.set(slug, [d.id])
  }
  return index
}

/**
 * The inverse of {@link propertyDrawerKey}: map a drawer key back to a
 * property-definition id.
 *
 * The `prop@` branch returns immediately and NEVER falls through to slug
 * matching: a name with no slug is keyed by its definition's id.
 */
export function resolveDrawerKey(
  key: string,
  propDefIds: Set<string>,
  slugToIds: Map<string, string[]>,
): string | null {
  if (key.startsWith('prop@')) {
    const rest = key.slice('prop@'.length)
    return propDefIds.has(rest) ? rest : null
  }

  const at = key.lastIndexOf('@')
  if (at !== -1) {
    const slug = key.slice(0, at)
    const idPrefix = key.slice(at + 1)
    const ids = slugToIds.get(slug)
    if (ids) {
      for (const id of ids) if (id.startsWith(idPrefix)) return id
    }
    return null
  }

  const ids = slugToIds.get(key)
  // An ambiguous plain slug resolves to nothing — the disambiguated form is
  // what carries the answer.
  if (ids && ids.length === 1) return present(ids[0])
  return null
}
