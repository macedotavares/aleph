import type { BlockWithPlacement } from '@aleph/shared'
import { ANCHOR_BLOCK_IDS, HOME_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { formatBlockLabel } from '../../lib/calendar.js'
import { SuggestionRow } from '../SuggestionRow.js'
import type { PickerItem } from './PickerPopover.js'

/**
 * Picker entries for every block matching `query`, drawn like the mention
 * popup (title, tags, breadcrumb). Shared by `move to…` and the search
 * node's node clause. With nothing typed, the blocks edited most recently,
 * so the list opens with somewhere to go. Anchors other than Home are never
 * offered: the Library is opened from the profile menu alone
 * (docs/plans/library-out-of-paths.md); `keep` narrows further.
 */
export async function searchBlockItems(
  query: string,
  keep: (hit: BlockWithPlacement) => boolean = () => true,
): Promise<PickerItem[]> {
  const q = query.trim()
  const hits = q === '' ? await localDataService.recentBlocks() : await localDataService.searchBlocks(q)
  return hits
    // Home is a place to pick; the other anchors are structure.
    .filter((h) => !(ANCHOR_BLOCK_IDS.has(h.block.id) && h.block.id !== HOME_BLOCK_ID))
    .filter(keep)
    .map((h) => {
      const title = formatBlockLabel(h.block.content, h.ancestors)
      return {
        id: h.block.id,
        label: title,
        content: <SuggestionRow title={title} tags={h.tags} ancestors={h.ancestors} heldIn={h.heldIn} />,
      }
    })
}
