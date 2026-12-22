// A tag's Text, read and set in the main process (backlog #31,
// docs/plans/built-text.md D1), and a row's building turned on again (D6),
// beside the bridge's others in `ipc.ts`, through its one `invoke`.

import type { BlockWithPlacement, BuiltTextPreview, TagTextBy } from '@aleph/shared'
import { invoke } from './ipc.js'

/** What builds the text of the rows a tag tags: the text you type, or its formula. */
export async function getTagTextBy(tagId: string): Promise<TagTextBy> {
  return invoke<TagTextBy>('get_tag_text_by', { tagId })
}

/** Set a tag's Text; Formula returns the `=THIS` row it wrote under a tag with none, else null. */
export async function setTagTextBy(tagId: string, by: TagTextBy): Promise<BlockWithPlacement | null> {
  return invoke<BlockWithPlacement | null>('set_tag_text_by', { tagId, by })
}

/** Build a row an edit outside Aleph stopped again (`on`), or stop it with `text` as its own, which the entry's undo asks for. */
export async function setRowBuilding(blockId: string, on: boolean, text: string | null): Promise<void> {
  await invoke('set_row_building', { blockId, on, text })
}

/** What the tag's text formula row `row` builds from `content`, its text now, shown after it while it is edited: one of the tag's rows, or a stand-in while none has the tag; null for any other row. */
export async function builtTextPreview(row: string, content: string): Promise<BuiltTextPreview | null> {
  return invoke<BuiltTextPreview | null>('built_text_preview', { row, content })
}
