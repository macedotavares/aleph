// Org link labels, written the way Org itself writes them
// (`org-link-make-string`): a zero-width space breaks every `]]` inside a
// label and follows a trailing `]`. Without it `[[id:W][Q1 [draft]]]` ends at
// its first `]]`, in Emacs as in every scanner here, and the last `]` spills
// out of the link. Every `[[` inside is broken too, which Org doesn't need:
// the scanners here count a `[[id:` in a label as a nested link, so a label
// showing a link's syntax as text (a title with `~[[id:\u2026][X]]~` in code)
// would run past its own `]]`. Content holds the escaped label; every
// reader unescapes. docs/plans/link-label-escaping.md.

const ZWSP = '\u200B'

/** A label as it goes between `][` and `]]`. */
export function escapeOrgLabel(label: string): string {
  return label
    .replace(/\[(?=\[)/gu, `[${ZWSP}`)
    .replace(/\](?=\])/gu, `]${ZWSP}`)
    .replace(/\]$/u, `]${ZWSP}`)
}

/** The label `escapeOrgLabel` was given. */
export function unescapeOrgLabel(label: string): string {
  return label.replaceAll(`[${ZWSP}`, '[').replaceAll(`]${ZWSP}`, ']')
}

/** `[[id:ID][LABEL]]` (or `[[ref:…]]`), the label escaped. */
export function formatOrgLink(id: string, label: string, scheme: 'id' | 'ref' = 'id'): string {
  return `[[${scheme}:${id}][${escapeOrgLabel(label)}]]`
}
