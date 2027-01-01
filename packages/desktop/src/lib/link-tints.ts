// Links take their target's tag colour (docs/plans/clones-pills-links.md,
// Miguel's ask of 2026-10-06): a mention of a tagged node reads in the
// colour its bullet takes, the tag's tint or the blend of several.
//
// A link is drawn from its text alone, wherever it is (an editor's first
// paint, a static render, a pill's content), and a node's tags change while
// it shows. So the tint is a stylesheet: one rule per colour, naming the
// links to the nodes that take it, which sets `--link-tint` on them; the
// link's own rules derive its ink and line from it (outline.css, packages/look). It names
// the nodes the window's links point at (`lib/link-tags.ts`, EA6), and every
// tag block, whose own colour its links take.

import type { TagColorValue } from '@aleph/shared'
import type { LinkTags } from './link-tags.js'
import { blendTagTints, tagTintVar } from '@aleph/look/tints'

/** The tag colour that lends a link none: the neutral (design-system D52, revised 2026-10-11). */
const LINK_UNTINTED: TagColorValue = 'neutral'

/**
 * The stylesheet that tints each link to a tagged node: a tag block's links
 * by its own colour, a tagged block's by its tags' blend, leaving out a tag
 * with no colour, and the neutral, which lends a link no colour: a link in
 * it reads as grey text, so a link to a node tagged only with it keeps the
 * accent (TASKS.md, 2026-10-11: links to a person or a meeting, whose tags
 * were navy, read grey "instead of accent", all through their References).
 * Rules are grouped by tint and ordered, so the same graph writes the same
 * text.
 */
export function linkTintCss(
  tagged: ReadonlyMap<string, LinkTags>,
  colorByTag: ReadonlyMap<string, TagColorValue>,
  tagNameById: ReadonlyMap<string, string>,
): string {
  const idsByTint = new Map<string, string[]>()
  const add = (id: string, tint: string | null) => {
    if (tint === null) return
    const ids = idsByTint.get(tint)
    if (ids === undefined) idsByTint.set(tint, [id])
    else ids.push(id)
  }
  for (const [id, name] of tagNameById) {
    const color = colorByTag.get(name)
    add(id, color === undefined || color === LINK_UNTINTED ? null : tagTintVar(color))
  }
  for (const [blockId, tags] of tagged) {
    if (tags === null || tags.length === 0 || tagNameById.has(blockId)) continue
    const tints: string[] = []
    for (const tag of tags) {
      const color = colorByTag.get(tag)
      if (color !== undefined && color !== LINK_UNTINTED) tints.push(tagTintVar(color))
    }
    add(blockId, blendTagTints(tints))
  }
  return [...idsByTint]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([tint, ids]) => {
      const selectors = ids.sort().map((id) => `.inline-link[data-link-id="${id}"]`).join(',\n')
      return `${selectors} {\n  --link-tint: ${tint};\n}`
    })
    .join('\n')
}

/** Where a formula's text is drawn: a formula row's editor and title, a formula's page title, a sentence's chip. */
const FORMULA_TEXT = ':is(.block-title-cell.is-formula, [data-formula-text], .inline-formula)'

/**
 * The stylesheet that draws a `#` before each link to a tag's block inside a
 * formula (backlog #1623), so `ANCESTOR(#meeting)` and `SUM(#invoice[Total])`
 * read as tags, as a tag reads everywhere else. Window only: the link's label
 * stays the tag's name in the file, the index and the editor's text. The mark
 * is the pill's `::before`, which a selection's band takes for a pill it
 * covers (outliner.css, D56), so a covered pill gets the same mark with the
 * band's positioning put back to the flow, and a pill in a closed reference
 * chip, which the chip's band covers, needs nothing more.
 */
export function tagMarkCss(tagNameById: ReadonlyMap<string, string>): string {
  if (tagNameById.size === 0) return ''
  const ids = [...tagNameById.keys()].sort()
  const link = (id: string) => `${FORMULA_TEXT} .inline-link[data-link-id="${id}"]`
  const plain = ids.map((id) => `${link(id)}::before`).join(',\n')
  const covered = ids.map((id) => `${link(id)}[data-in-selection]:not(.formula-field .inline-link)::before`).join(',\n')
  return [
    `${plain} {\n  content: '#';\n}`,
    `${covered} {\n  content: '#';\n  position: static;\n  z-index: auto;\n  inset-inline: auto;\n  height: auto;\n  background: none;\n}`,
  ].join('\n')
}
