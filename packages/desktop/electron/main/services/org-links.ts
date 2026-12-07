// Org links read as text: `[[id:uuid][label]]` becomes its label. A leaf that
// imports nothing, so a module that reads a label stays out of the placements
// module's import loops (docs/plans/open-services-loop.md, Cut B).

/**
 * Strip org links `[[id:uuid][label]]` → `label`. Non-link text is kept as-is.
 *
 * PORT NOTE: the malformed-link branch emits the text before the `[[` twice —
 * once when the prefix is copied, then again as part of `remaining[..start+1]`.
 * Content containing an unterminated `[[id:` therefore comes back with a
 * duplicated prefix. Ported unchanged so the differential harness stays valid.
 */
export function stripOrgLinks(content: string): string {
  let result = ''
  let remaining = content
  while (remaining.length > 0) {
    const start = remaining.indexOf('[[id:')
    if (start !== -1) {
      // Copy text before the link
      result += remaining.slice(0, start)
      const afterPrefix = remaining.slice(start)
      // Find the ][
      const mid = afterPrefix.indexOf('][')
      if (mid !== -1) {
        const labelPart = afterPrefix.slice(mid + 2)
        // Find closing ]]
        const end = labelPart.indexOf(']]')
        if (end !== -1) {
          result += labelPart.slice(0, end)
          remaining = labelPart.slice(end + 2)
          continue
        }
      }
      // Malformed link — copy the [[ and advance past it
      result += remaining.slice(0, start + 1)
      remaining = remaining.slice(start + 1)
    } else {
      result += remaining
      break
    }
  }
  return result
}
