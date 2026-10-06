// Links take their target's tag colour (docs/plans/clones-pills-links.md,
// Miguel's ask of 2026-10-06): a mention of a tagged node reads in the
// colour its bullet takes, the tag's tint or the blend of several.
//
// A link is drawn from its text alone, wherever it is (an editor's first
// paint, a static render, a pill's content), and a node's tags change while
// it shows. So the tint is a stylesheet: one rule per colour, naming the
// links to every node that takes it, which sets `--link-tint` on them; the
// link's own rules derive its ink and line from it (outliner.css).

import type { TagColorName, TaggedBlock } from '@aleph/shared'
import { blendTagTints, tagTintVar } from './tag-tint.js'

/**
 * The stylesheet that tints each link to a tagged node: a tag block's links
 * by its own colour, a tagged block's by its tags' blend, leaving out a tag
 * with no colour. Rules are grouped by tint and ordered, so the same graph
 * writes the same text.
 */
export function linkTintCss(
  tagged: readonly TaggedBlock[],
  colorByTag: ReadonlyMap<string, TagColorName>,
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
    add(id, color === undefined ? null : tagTintVar(color))
  }
  for (const { blockId, tags } of tagged) {
    if (tagNameById.has(blockId)) continue
    const tints: string[] = []
    for (const tag of tags) {
      const color = colorByTag.get(tag)
      if (color !== undefined) tints.push(tagTintVar(color))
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
