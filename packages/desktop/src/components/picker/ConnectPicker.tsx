import { ANCHOR_BLOCK_IDS } from '@aleph/shared'
import { SEARCH_ALL_LIMIT } from '../../hooks/useSearchAll.js'
import { localDataService } from '../../services/local-data-service.js'
import { PickerPopover } from './PickerPopover.js'
import { searchBlockItems } from './blockItems.js'

/**
 * Connect…'s picker (TQ1, docs/plans/trail-queries.md, Asking): the shared
 * `PickerPopover` over every block, for Y, the other end of "connect X to
 * Y". It finds Y as Cmd+F finds a block (TQ4, your answer of 2026-10-20):
 * the blocks named from what is typed, then the text search and the meaning
 * index as one list, so a phrase finds the block it means though no heading
 * reads it. X itself and the anchors aren't offered: an anchor is never a
 * stop in the middle, and joins nothing as an end.
 */
export function ConnectPicker({
  anchorEl,
  fromId,
  onPick,
  onClose,
}: {
  anchorEl: HTMLElement | null
  fromId: string
  onPick: (toId: string) => void
  onClose: () => void
}) {
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={(query) => searchBlockItems(
        query,
        (h) => h.block.id !== fromId && !ANCHOR_BLOCK_IDS.has(h.block.id),
        (q) => localDataService.searchAll(q, SEARCH_ALL_LIMIT),
      )}
      placeholder="Connect to…"
      emptyText="No blocks match."
      onPick={(item) => {
        onClose()
        onPick(item.id)
      }}
      onClose={onClose}
    />
  )
}
