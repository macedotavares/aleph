/**
 * A tag's name as the org file can carry it: lowercase, and only letters,
 * digits, `_` and `-`, with runs of anything else collapsed to one `-`.
 *
 * Tags ride on headings as `:a:b:`, and the heading-tag grammar
 * (`packages/org/src/heading-tags.ts`) drops anything outside that set, so a
 * tag named "Book Club" would not survive a reload on the blocks carrying
 * it. The `#` menu has always applied this; a row typed in the Tags outline
 * did not, which made "Book Club" and #book-club two different tags.
 */
export function canonicalTagName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}
