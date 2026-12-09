// A node's other names, `:ALIASES:` (docs/plans/other-names.md), in
// org-roam's format for `:ROAM_ALIASES:`: names separated by spaces, a name
// holding whitespace, a `"` or a `\` in quotes, with those two escaped by a
// backslash. Emacs reads it back with `split-string-and-unquote`.

/** A quoted word from `start` (past its opening quote) to the next unescaped quote, or to the line's end; where it stopped. */
function readQuoted(text: string, start: number): { word: string; end: number } {
  let word = ''
  let j = start
  while (j < text.length && text[j] !== '"') {
    if (text[j] === '\\' && j + 1 < text.length) {
      word += text[j + 1] ?? ''
      j += 2
    } else {
      word += text[j] ?? ''
      j += 1
    }
  }
  return { word, end: j }
}

/** The words of a line, a quoted one with its quotes off and its escapes read, `""` kept as `''`. */
export function splitQuoted(text: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    while (i < text.length && /\s/u.test(text.charAt(i))) i++
    if (i >= text.length) break
    if (text[i] === '"') {
      const quoted = readQuoted(text, i + 1)
      out.push(quoted.word)
      i = quoted.end + 1
    } else {
      let j = i
      while (j < text.length && !/\s/u.test(text.charAt(j))) j++
      out.push(text.slice(i, j))
      i = j
    }
  }
  return out
}

/** The names on an `:ALIASES:` line, in the order written. */
export function parseAliases(text: string): string[] {
  return splitQuoted(text).filter((name) => name !== '')
}

/** The `:ALIASES:` line's value for `names`. */
export function formatAliases(names: readonly string[]): string {
  return names.map((n) => (/[\s"\\]/u.test(n) ? `"${n.replace(/[\\"]/gu, '\\$&')}"` : n)).join(' ')
}
