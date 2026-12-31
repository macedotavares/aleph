// A node's text between Aleph and an app (backlog #2289). An app reads a
// text as the index and the file keep it, each link written whole, and
// edit_node takes that same form, so a text sent back as it was read changes
// nothing, and one changed word changes one word. Before, a link was read as
// its label alone, and an app that sent the text back wrote the name with no
// link. Which names were links is never guessed: two nodes can share a name.

import { closingOfLabel, present, unescapeOrgLabel, ZWSP, type Block } from '@aleph/shared'

const LINK = /\[\[id:([0-9a-f-]+)\]\[((?:(?!\]\]).)*)\]\]/gu

/** The nodes a text links to, each once, by id and by the label its first link has. */
export function mentionsOf(content: string): Array<{ id: string; text: string }> {
  const out = new Map<string, string>()
  for (const m of content.matchAll(LINK)) if (!out.has(present(m[1]))) out.set(present(m[1]), unescapeOrgLabel(present(m[2])))
  return [...out].map(([id, text]) => ({ id, text }))
}

/** The text `edit_node` changes: a node's own, or for a node its tag builds the text typed in it. */
export const editedText = (block: Block): string => block.built?.typed ?? block.content

/**
 * The text an app sends for a node, as edit_node writes it: null where it is
 * one the app read of the node, unchanged (`shown` is its text, which for a
 * node its tag builds is the built one). A link comes back with the escapes
 * of its label (`linksAsKept`).
 */
export function textToWrite(block: Block, given: string, shown: string): string | null {
  const was = editedText(block)
  const text = linksAsKept(given, was)
  return text === was || text === shown ? null : text
}

/**
 * `given` with each link of `was` that lost the zero-width spaces of its
 * label written as `was` writes it. A label holding brackets or markup keeps
 * such a space as its escape (`org-label.ts`), and a model can drop what it
 * can't see: `[[id:…][Plan [draft]]]` would then end at its first `]]`. A
 * link is matched whole, its id and its label, so no name is taken for one.
 */
function linksAsKept(given: string, was: string): string {
  if (!was.includes(ZWSP)) return given
  let text = given
  for (const { index, 0: opening } of was.matchAll(/\[\[[^[\]]+\]\[/gu)) {
    const end = closingOfLabel(was, index + opening.length)
    if (end < 0) continue
    const link = was.slice(index, end + 2)
    const bare = link.replaceAll(ZWSP, '')
    if (bare !== link && !was.includes(bare)) text = text.replaceAll(bare, () => link)
  }
  return text
}
