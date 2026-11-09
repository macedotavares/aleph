// The links in a block's text as the graph reads them: the targets of its
// `[[id:…]]` links, whether it is one link and nothing else, and its text
// with each link as its label. Pure, so the index's triggers can call them
// (`../db/graph-text.ts`).

const NEEDLE = '[[id:'
const UUID_LEN = 36

/**
 * Extract every `[[id:UUID][...]]` target referenced inside a block's content.
 * Aleph's inline links are stored as raw text in `blocks.content` rather than
 * in a normalized links table, so the graph has to scan content directly to
 * find them. Same convention as the org parser uses.
 */
export function extractInlineLinkTargets(content: string): string[] {
  const out: string[] = []
  let from = 0
  for (;;) {
    const rel = content.indexOf(NEEDLE, from)
    if (rel === -1) return out
    const abs = rel + NEEDLE.length
    const slice = content.slice(abs, abs + UUID_LEN)
    // A short tail means the content ended mid-UUID; nothing to match.
    if (slice.length === UUID_LEN) {
      // Quick UUID-shape check: dashes at fixed positions. We don't
      // validate hex digits — bad UUIDs just won't match any block.
      if (slice[8] === '-' && slice[13] === '-' && slice[18] === '-' && slice[23] === '-') {
        out.push(slice)
      }
    }
    from = abs
  }
}

/**
 * True when `content` is exactly one inline `[[id:…]]` reference and
 * nothing else (whitespace around it is allowed). These "mention pill"
 * blocks have no identity of their own — they're a labelled pointer at
 * the link target — so the graph view treats them as the target rather
 * than rendering a duplicate node.
 *
 * Example: a block whose only content is `[[id:UUID][Marta]]` would
 * otherwise show up as a second "Marta" node connected to the canonical
 * Marta, which reads as "Marta connected to itself."
 */
export function isPureMentionBlock(content: string): boolean {
  const trimmed = content.trim()
  if (!trimmed.startsWith(NEEDLE) || trimmed.length < NEEDLE.length + UUID_LEN + 2) {
    return false
  }
  const afterUuidIdx = NEEDLE.length + UUID_LEN
  const afterUuid = trimmed.slice(afterUuidIdx)
  let linkEndIdx: number
  if (afterUuid.startsWith(']]')) {
    linkEndIdx = afterUuidIdx + 2
  } else if (afterUuid.startsWith('][')) {
    const labelPart = afterUuid.slice(2)
    const close = labelPart.indexOf(']]')
    if (close === -1) return false
    linkEndIdx = afterUuidIdx + 2 + close + 2
  } else {
    return false
  }
  return /^\s*$/.test(trimmed.slice(linkEndIdx))
}

/**
 * Replace every `[[id:UUID][LABEL]]` with just `LABEL` for human-readable
 * node labels and tooltips. Link-less variants (`[[id:UUID]]`) collapse to
 * empty string. Anything that doesn't parse cleanly is passed through
 * verbatim — labels are best-effort, never load-bearing.
 */
export function renderInlineLinks(content: string): string {
  let out = ''
  let rest = content
  for (;;) {
    const start = rest.indexOf(NEEDLE)
    if (start === -1) {
      out += rest
      return out
    }
    out += rest.slice(0, start)
    const after = rest.slice(start + NEEDLE.length)
    if (after.length < UUID_LEN) {
      out += NEEDLE
      rest = after
      continue
    }
    // PORT NOTE: the original sliced the 36 UUID bytes with a byte index and
    // would panic when a multibyte character straddled that offset (a
    // malformed link such as `[[id:` + 35 ASCII chars + `é`). Slicing by
    // string index here simply yields the split halves instead, so the
    // malformed-link path below handles it rather than crashing. Kept as a
    // divergence because the original behaviour is unreproducible.
    const afterUuid = after.slice(UUID_LEN)
    if (afterUuid.startsWith('][')) {
      const labelPart = afterUuid.slice(2)
      const end = labelPart.indexOf(']]')
      if (end !== -1) {
        out += labelPart.slice(0, end)
        rest = labelPart.slice(end + 2)
        continue
      }
    } else if (afterUuid.startsWith(']]')) {
      rest = afterUuid.slice(2)
      continue
    }
    // Malformed link — emit literally and step past the needle.
    out += NEEDLE
    rest = after
  }
}
