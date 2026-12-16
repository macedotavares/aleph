import type { BlockWithPlacement } from '@aleph/shared'
import { ANCHOR_BLOCK_IDS, HOME_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { formatBlockLabel } from '../../lib/calendar.js'
import { SuggestionRow } from '../SuggestionRow.js'
import type { PickerItem } from './PickerPopover.js'

/**
 * Picker entries for every block matching `query`, drawn like the mention
 * popup (title, tags, breadcrumb). Shared by `move to…`, the search node's
 * node clause and Connect…; `find` is the search they read, given what is
 * typed, trimmed: with nothing typed, the blocks edited most recently, so
 * the list opens with somewhere to go. Connect…'s keeps to the blocks its
 * question reaches. Anchors other than Home are never offered: the Library
 * is opened from the sidebar alone (docs/plans/library-out-of-paths.md);
 * `keep` narrows further.
 */
export async function searchBlockItems(
  query: string,
  keep: (hit: BlockWithPlacement) => boolean = () => true,
  find: (query: string) => Promise<BlockWithPlacement[]> = (q) =>
    q === '' ? localDataService.recentBlocks() : localDataService.searchBlocks(q),
): Promise<PickerItem[]> {
  const hits = await find(query.trim())
  return hits
    // Home is a place to pick; the other anchors are structure.
    .filter((h) => !(ANCHOR_BLOCK_IDS.has(h.block.id) && h.block.id !== HOME_BLOCK_ID))
    .filter(keep)
    .map((h) => {
      const title = formatBlockLabel(h.block.content, h.ancestors)
      return {
        id: h.block.id,
        label: title,
        content: <SuggestionRow title={title} id={h.block.id} content={h.block.content} tags={h.tags} ancestors={h.ancestors} heldIn={h.heldIn} />,
        // Found by what was typed may have meant (S5): under the picker's label.
        ...(h.near !== undefined ? { near: true } : {}),
      }
    })
}
