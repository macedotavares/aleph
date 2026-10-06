// A node's other names, `:ALIASES:` (docs/plans/other-names.md), in
// org-roam's format for `:ROAM_ALIASES:`: names separated by spaces, a name
// holding whitespace, a `"` or a `\` in quotes, with those two escaped by a
// backslash. Emacs reads it back with `split-string-and-unquote`.

/** The names on an `:ALIASES:` line, in the order written. */
export function parseAliases(text: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    while (i < text.length && /\s/u.test(text[i]!)) i++
    if (i >= text.length) break
    if (text[i] === '"') {
      // A quoted name runs to the next unescaped quote, or to the line's end.
      let name = ''
      let j = i + 1
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\' && j + 1 < text.length) {
          name += text[j + 1]
          j += 2
        } else {
          name += text[j]
          j += 1
        }
      }
      if (name !== '') out.push(name)
      i = j + 1
    } else {
      let j = i
      while (j < text.length && !/\s/u.test(text[j]!)) j++
      out.push(text.slice(i, j))
      i = j
    }
  }
  return out
}

/** The `:ALIASES:` line's value for `names`. */
export function formatAliases(names: readonly string[]): string {
  return names.map((n) => (/[\s"\\]/u.test(n) ? `"${n.replace(/[\\"]/gu, '\\$&')}"` : n)).join(' ')
}
