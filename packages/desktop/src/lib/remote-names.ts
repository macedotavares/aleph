// The current name of another person's node, drawn over every pill of a
// reference to it (docs/plans/n5-remote-nodes.md, D29, D30 and 4.10). The
// pill's own text stays the name the file holds, because the editor saves a
// pill's name from its text; a generated stylesheet hides that text and draws
// the kept copy's name in the pill's `::after`, as pills take their icon from
// a stylesheet (`link-icons.ts`). The name is a stranger's text written into
// the app's styles, so every character of it that is no ASCII letter or digit
// is written as a CSS escape, and the address in the selector is built from
// the reference's checked parts and escaped the same way.

import { referenceAddress, type RemoteHead } from '@aleph/shared'

const PLAIN = /^[A-Za-z0-9]$/u

/** `text` as a CSS string: every character that is no ASCII letter or digit written as `\` and its code point in hex, then a space. */
export function cssString(text: string): string {
  let out = '"'
  for (const char of text) out += PLAIN.test(char) ? char : `\\${(char.codePointAt(0) ?? 0).toString(16)} `
  return `${out}"`
}

/**
 * The rules drawing each head's name over the pills of its reference, in the
 * order of their addresses: the pill's label taken out of the flow and
 * hidden, and the name as the pill's `::after`, with the label's line under
 * it. A head with no name (no kept copy) writes no rule, so its pills show
 * the file's name.
 */
export function nameRules(heads: Iterable<RemoteHead>): string {
  const named = new Map<string, string>()
  for (const head of heads) {
    if (head.name === null || head.name === '') continue
    named.set(referenceAddress(head.reference), head.name)
  }
  return [...named]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([address, name]) => {
      const pill = `.remote-on .web-link[data-href=${cssString(address)}]`
      return (
        `${pill} > .web-link-label {\n  visibility: hidden;\n  position: absolute;\n}\n` +
        `${pill}::after {\n  content: ${cssString(name)};\n  border-bottom: 1px solid var(--accent-edge);\n  padding-bottom: 1px;\n}`
      )
    })
    .join('\n')
}
