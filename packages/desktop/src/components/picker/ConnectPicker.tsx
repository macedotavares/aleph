import { ANCHOR_BLOCK_IDS } from '@aleph/shared'
import { PickerPopover } from './PickerPopover.js'
import { searchBlockItems } from './blockItems.js'

/**
 * Connect…'s picker (TQ1, docs/plans/trail-queries.md, Asking): the shared
 * `PickerPopover` over every block, for Y, the other end of "connect X to
 * Y". X itself and the anchors aren't offered: an anchor is never a stop in
 * the middle, and joins nothing as an end.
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
      load={(query) => searchBlockItems(query, (h) => h.block.id !== fromId && !ANCHOR_BLOCK_IDS.has(h.block.id))}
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
