/**
 * A tag's name as the org file can carry it: lowercase, and only letters,
 * digits, `_` and Org's `@`, `#` and `%`, with runs of anything else
 * collapsed to one `_`.
 *
 * Tags ride on headings as `:a:b:`, and Org allows letters, digits, `_`, `@`,
 * `#` and `%` in a tag. Anything else, `-` included, makes Emacs and uniorg
 * read the whole `:…:` run as part of the heading's title. `-` was the
 * separator until 2026-09-27; the loader renames tags that still carry one
 * (`org-sync/load.ts`, pass 3a). Every path that names a tag goes through
 * here: the `#` menu, the tag input, and a row typed in the Tags outline.
 */
export function canonicalTagName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_@#%]/gu, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

/**
 * A tag's name as the UI shows it: every `_` read as a space. The org file
 * keeps `_` (`canonicalTagName`), since a tag can hold no space; the user
 * typed a space, and sees one. A tag typed with a real underscore shows a
 * space too, the trade-off chosen on 2026-09-27.
 */
export function displayTagName(name: string): string {
  return name.replaceAll('_', ' ')
}
