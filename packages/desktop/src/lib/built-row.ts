// The text a row's editor holds (backlog #31, docs/plans/built-text.md): a
// row its tag's formula builds holds what you typed, so a keystroke edits
// that and the formula builds the row from it once the writes pause; the
// built text stands in its place at rest. Any other row holds its text.

import type { Block } from '@aleph/shared'

/** What a row's editor holds: a built row's typed text, any other row's text. */
export function editorTextOf(block: Pick<Block, 'content' | 'built'>): string {
  return block.built?.typed ?? block.content
}
