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

/** Every `[[id:uuid][label]]` in `s`, as (uuid, label) pairs. */
export function extractInlineLinks(s: string): Array<[string, string]> {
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
    const closeLabel = labelPart.indexOf(']')
    if (closeLabel === -1) break
    out.push([uuid, labelPart.slice(0, closeLabel)])
    rest = labelPart.slice(closeLabel + 1)
  }
  return out
}

/**
 * Split a drawer value into (displayText, refBlockId) pairs.
 *
 * The loop consumes one `[[id:…][…]]` at a time, trimming between them, which
 * is what makes the legacy space-joined multi-value form work — 32 such lines
 * in one backup file alone. Parsing only the first link drops every value
 * after it, and the writer then makes the loss permanent on the next save.
 *
 * A value with no link yields `[text, null]`; the caller manufactures a
 * backing block so a stored row always has a ref.
 */
export function parsePropertyValues(raw: string): Array<[string, string | null]> {
  const results: Array<[string, string | null]> = []
  let s = raw.trim()
  while (s.length > 0) {
    if (s.startsWith('[[id:')) {
      const rest = s.slice(5)
      const bracket = rest.indexOf(']')
      if (bracket !== -1) {
        const uuid = rest.slice(0, bracket)
        const afterUuid = rest.slice(bracket + 1)
        if (afterUuid.startsWith('[')) {
          const labelPart = afterUuid.slice(1)
          const end = labelPart.indexOf(']')
          if (end !== -1) {
            const label = labelPart.slice(0, end)
            // 5 for "[[id:", the uuid, "]", "[", the label, "]", "]"
            const consumed = 5 + bracket + 1 + 1 + end + 1 + 1
            results.push([label, uuid])
            s = s.slice(consumed).replace(/^\s+/u, '')
            continue
          }
        }
      }
      // Looked like a link but is malformed — keep the whole remainder as
      // free text rather than silently dropping it.
      results.push([s, null])
      break
    }
    results.push([s, null])
    break
  }
  return results
}
