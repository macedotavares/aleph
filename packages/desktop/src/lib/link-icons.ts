// A node's icon before every link to it and every pill of it
// (docs/plans/page-icons-and-covers.md): one stylesheet, a rule a node,
// drawing the icon in the link's `::before`, as the tints are drawn
// (`link-tints.ts`). The link's text holds no icon, so a copy, a search and
// the caret never meet one. The icon's `content` is important: a selected
// pill's rule takes its `::before` away, and a link inside a selection draws
// its band there; such a link draws its band in its own background, as a
// wrapped link does, its `::before` the icon's.

/** `text` as a CSS string. */
const cssString = (text: string) => `"${text.replace(/["\\]/gu, (c) => `\\${c}`)}"`

/** The rules drawing each node's icon before its links, in the order of their ids. */
export function linkIconCss(icons: ReadonlyMap<string, string>): string {
  return [...icons]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, icon]) => {
      const link = `.inline-link[data-link-id=${cssString(id)}]`
      return (
        `${link}::before {\n  content: ${cssString(icon)} !important;\n  margin-right: 0.2em;\n  font-family: var(--font-emoji);\n  font-style: normal;\n  font-weight: normal;\n}\n` +
        `${link}[data-in-selection='']::before {\n  position: static;\n  background: none;\n}\n` +
        `${link}[data-in-selection=''] {\n  background-image: linear-gradient(var(--selection), var(--selection));\n}`
      )
    })
    .join('\n')
}
