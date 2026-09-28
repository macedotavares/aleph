// `parse_heading_tags` — split supertags off the end of a heading.
//
// Two spaces before the colon run is the ONLY delimiter. One space means the
// colon run is ordinary content, so a heading like "Note  :see this:" must not
// be mangled. A regex such as /\s+:(...):$/ gets this wrong.
//
// See docs/plans/a1-org-spec/read-path.md R6.

// Rust's `char::is_alphanumeric` is Unicode-aware (`is_alphabetic ||
// is_numeric`), so `:reunião:` is a valid tag — three live headings in
// workspace.org depend on it. Note this is the OPPOSITE of slugify, which
// treats non-ASCII as a separator.
//
// `-` is read, though Org does not allow it, so the loader can find the tags
// Aleph wrote with one before 2026-09-27 and rename them to `_`
// (`org-sync/load.ts`, pass 3a). Aleph writes `_` since. `@`, `#` and `%`
// are Org's own (`:work:@home:`); a tag Emacs wrote with one used to be
// dropped on the next save (docs/plans/emacs-org-file.md).
const TAG_CHAR = /^[\p{Alphabetic}\p{Nd}\p{Nl}\p{No}_@#%-]+$/u

export function parseHeadingTags(text: string): { content: string; tags: string[] } {
  const trimmed = text.replace(/\s+$/u, '')
  const idx = trimmed.lastIndexOf('  :')
  if (idx !== -1) {
    const candidate = trimmed.slice(idx + 2)
    if (candidate.startsWith(':') && candidate.endsWith(':') && candidate.length > 2) {
      const inner = candidate.slice(1, candidate.length - 1)
      // Tokens failing the char filter are silently dropped while the rest are
      // kept, and the whole "  :…:" run is still stripped from the content.
      const tags = inner.split(':').filter(t => t.length > 0 && TAG_CHAR.test(t))
      if (tags.length > 0) {
        // EXACTLY the two-space delimiter is consumed. Spaces before it are
        // content, and the writer re-emits them: stripping them here rewrote
        // the user's heading on the first load after they saved it, because
        // SQLite still held "Ethan Sorel " while the file came back
        // "Ethan Sorel". `lastIndexOf` already anchors on the LAST "  :", so
        // content that itself ends in spaces keeps every one of them.
        return { content: trimmed.slice(0, idx), tags }
      }
    }
  }
  return { content: trimmed, tags: [] }
}
