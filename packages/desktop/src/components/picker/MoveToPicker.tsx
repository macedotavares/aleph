import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'
import { searchBlockItems } from './blockItems.js'

// Stands in for today's day block until it is picked: the day is created on
// the pick, so merely opening the picker never adds a day to the calendar.
const TODAY = 'move-to:today'

// The destinations offered before anything is typed.
const DEFAULTS: PickerItem[] = [
  { id: TODAY, label: 'Today', content: <SuggestionRow title="Today" /> },
  { id: HOME_BLOCK_ID, label: 'Home', content: <SuggestionRow title="Home" /> },
]

/**
 * The `move to…` picker: the shared `PickerPopover` over every block, with
 * Today and Home offered first. A block can't go under itself, a
 * descendant, the parent it is already in, an anchor other than Home, the
 * Library (it files itself, O7), or a search node, whose children are its
 * results. With several
 * blocks (a selection, O3) none of them nor anything under them is offered.
 */
export function MoveToPicker({
  anchorEl,
  blockIds,
  parentId,
  onMove,
  onClose,
}: {
  anchorEl: HTMLElement | null
  blockIds: string[]
  /** The parent all of them share, if any: it is not offered. */
  parentId: string | null
  onMove: (destinationId: string) => void
  onClose: () => void
}) {
  const load = async (query: string): Promise<PickerItem[]> => {
    const q = query.trim()
    if (q === '') return DEFAULTS.filter((d) => d.id !== parentId)
    const moving = new Set(blockIds)
    return searchBlockItems(q, (h) => {
      const id = h.block.id
      if (moving.has(id) || id === parentId) return false
      if (id === LIBRARY_BLOCK_ID) return false
      if (h.block.kind === 'search') return false
      return !(h.ancestors ?? []).some((a) => moving.has(a.blockId))
    })
  }

  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder="Move to…"
      emptyText="No blocks match."
      onPick={(item) => {
        onClose()
        if (item.id !== TODAY) {
          onMove(item.id)
          return
        }
        void localDataService.getOrCreateToday().then((path) => onMove(path.dayId))
      }}
      onClose={onClose}
    />
  )
}
