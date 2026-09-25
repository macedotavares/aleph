// Org link scanning — a byte-faithful port of the Rust `walk_link`,
// `flatten_org_label`, `parse_org_link` and `parse_sole_placement_heading`.
//
// WHY BYTES. The Rust operates on `&[u8]` and returns byte offsets. JavaScript
// string indices are UTF-16 code units. `ACME.org` contains 40 link labels with
// non-ASCII characters ("Reunião sobre coisas", "Bruno"), so a port using
// String.indexOf/slice would compute offsets that disagree with the Rust and
// corrupt those labels. Every scanner here therefore works on a Uint8Array.
//
// See docs/plans/a1-org-spec/read-path.md and compat-and-edges.md.

const enc = new TextEncoder()
const dec = new TextDecoder()

export function toBytes(s: string): Uint8Array {
  return enc.encode(s)
}

function fromBytes(b: Uint8Array): string {
  return dec.decode(b)
}

function startsWithAt(bytes: Uint8Array, at: number, needle: Uint8Array): boolean {
  if (at + needle.length > bytes.length) return false
  for (let i = 0; i < needle.length; i++) {
    if (bytes[at + i] !== needle[i]) return false
  }
  return true
}

const ID_PREFIX = enc.encode('[[id:')
const REF_PREFIX = enc.encode('[[ref:')
const BRACKET = 0x5d // ']'
const OPEN_BRACKET = 0x5b // '['

/**
 * Byte offsets of an `[[id:UUID][LABEL]]` starting at `start`.
 * Returns `[idStart, labelStart, labelEnd]` where
 *   uuid  = bytes[idStart .. labelStart - 2]
 *   label = bytes[labelStart .. labelEnd]
 *   next  = labelEnd + 2
 * Depth-counts nested `[[id:` so a label containing a link is matched whole.
 */
export function walkLink(
  bytes: Uint8Array,
  start: number,
): [number, number, number] | null {
  if (!startsWithAt(bytes, start, ID_PREFIX)) return null
  const idSearchStart = start + 5
  let idEndAbs = -1
  for (let i = idSearchStart; i < bytes.length; i++) {
    if (bytes[i] === BRACKET) { idEndAbs = i; break }
  }
  if (idEndAbs < 0) return null
  if (bytes[idEndAbs + 1] !== OPEN_BRACKET) return null

  const labelStart = idEndAbs + 2
  let depth = 1
  let j = labelStart
  while (j < bytes.length) {
    if (startsWithAt(bytes, j, ID_PREFIX)) {
      depth += 1
      j += 5
    } else if (bytes[j] === BRACKET && bytes[j + 1] === BRACKET) {
      if (depth === 1) return [idSearchStart, labelStart, j]
      depth -= 1
      j += 2
    } else {
      j += 1
    }
  }
  return null
}

const ZWSP = '​'

/**
 * A link label as Org itself writes one (`org-link-make-string`): a zero-width
 * space breaks every `]]` inside the label and follows a trailing `]`. Without
 * it `[[id:W][Q1 [draft]]]` ends at the first `]]`, in Emacs as in every
 * scanner here, and the last `]` spills out of the link.
 */
export function escapeOrgLabel(label: string): string {
  return label.replace(/\](?=\])/gu, `]${ZWSP}`).replace(/\]$/u, `]${ZWSP}`)
}

/** The label `escapeOrgLabel` was given. */
export function unescapeOrgLabel(label: string): string {
  return label.replaceAll(`]${ZWSP}`, ']')
}

/**
 * Collapse every `[[id:UUID][LABEL]]`, recursively, to its plain-text label.
 * Nested links are flattened so the org file emits a single clean label.
 */
export function flattenOrgLabel(s: string): string {
  const bytes = toBytes(s)
  const out: number[] = []

  function walk(b: Uint8Array): void {
    let i = 0
    let textStart = 0
    while (i < b.length) {
      if (startsWithAt(b, i, ID_PREFIX)) {
        const hit = walkLink(b, i)
        if (hit) {
          const [, labelStart, labelEnd] = hit
          for (let k = textStart; k < i; k++) out.push(b[k]!)
          walk(b.subarray(labelStart, labelEnd))
          i = labelEnd + 2
          textStart = i
          continue
        }
      }
      i += 1
    }
    if (textStart < b.length) {
      for (let k = textStart; k < b.length; k++) out.push(b[k]!)
    }
  }

  walk(bytes)
  return fromBytes(new Uint8Array(out))
}

/**
 * Parse a string that is EXACTLY one `[[id:UUID][label]]` link and nothing
 * else. Trailing prose means the heading is content that mentions a block,
 * not a clone of it — so this returns null and the caller treats it as a
 * normal block. Getting this wrong deletes the heading and all its children.
 */
export function parseOrgLink(s: string): { uuid: string; label: string } | null {
  const trimmed = s.trim()
  const bytes = toBytes(trimmed)
  const hit = walkLink(bytes, 0)
  if (!hit) return null
  const [idSearchStart, labelStart, labelEnd] = hit
  const trail = labelEnd + 2
  if (fromBytes(bytes.subarray(trail)).trim() !== '') return null
  const uuid = fromBytes(bytes.subarray(idSearchStart, labelStart - 2))
  const label = fromBytes(bytes.subarray(labelStart, labelEnd))
  return { uuid, label: flattenOrgLabel(label) }
}

/**
 * A heading-level sole link in either `[[id:UUID][label]]` (categorization
 * placement) or `[[ref:UUID][label]]` (reference placement) form.
 *
 * The `ref:` walker is deliberately a SEPARATE scanner from `walkLink`: it
 * counts both prefixes and advances by 6 rather than 5. Unifying them changes
 * which headings are treated as clones.
 */
export function parseSolePlacementHeading(
  s: string,
): { uuid: string; label: string; isReference: boolean } | null {
  const trimmed = s.trim()
  const asId = parseOrgLink(trimmed)
  if (asId) return { ...asId, isReference: false }

  const bytes = toBytes(trimmed)
  if (!startsWithAt(bytes, 0, REF_PREFIX)) return null
  const idSearchStart = 6
  let idEndAbs = -1
  for (let i = idSearchStart; i < bytes.length; i++) {
    if (bytes[i] === BRACKET) { idEndAbs = i; break }
  }
  if (idEndAbs < 0) return null
  if (bytes[idEndAbs + 1] !== OPEN_BRACKET) return null

  const labelStart = idEndAbs + 2
  let depth = 1
  let j = labelStart
  while (j < bytes.length) {
    if (startsWithAt(bytes, j, ID_PREFIX)) { depth += 1; j += 5 }
    else if (startsWithAt(bytes, j, REF_PREFIX)) { depth += 1; j += 6 }
    else if (bytes[j] === BRACKET && bytes[j + 1] === BRACKET) {
      if (depth === 1) {
        if (fromBytes(bytes.subarray(j + 2)).trim() !== '') return null
        return {
          uuid: fromBytes(bytes.subarray(idSearchStart, labelStart - 2)),
          label: flattenOrgLabel(fromBytes(bytes.subarray(labelStart, j))),
          isReference: true,
        }
      }
      depth -= 1
      j += 2
    } else { j += 1 }
  }
  return null
}
